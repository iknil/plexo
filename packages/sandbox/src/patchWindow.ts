/**
 * @file patchWindow.ts
 * @description Secures and intercepts operations on the iframe Window.
 * Isolates global state execution by creating an independent subset of the Window API.
 * This proxy layer prevents evaluated code from mutating the host environment (`window`)
 * and maps necessary standard constructors (`Array`, `Object`) locally so that prototype
 * and `instanceof` inferences remain accurate within the boundary.
 */

import { getTargetValue } from './utils';
import { proxyEventEffect } from './eventProxy';

// Symbols to identify native constructors that have been patched
const ObjectSymbol = Symbol('Object');
const FuncSymbol = Symbol('Func');
const RegSymbol = Symbol('Reg');
const PromiseSymbol = Symbol('Promise');

// Store the original instanceof operator logic
const originInsOf = Object[Symbol.hasInstance];

// WeakMap tracking proxy origins
const protoMap = new WeakMap();

// Standard JavaScript constructors that require synchronization between Host and Sandbox
// to ensure accurate cross-boundary type checking.
const globalConstructors = [
  'Object',
  'Array',
  'String',
  'Number',
  'Boolean',
  'Date',
  'RegExp',
  'Map',
  'Set',
  'WeakMap',
  'WeakSet',
  'Error',
  'TypeError',
  'SyntaxError',
  'ReferenceError',
  'RangeError',
  'URIError',
  'EvalError',
  'Promise',
  'Function',
];

/**
 * Patches the global constructors of the Sandbox `iframeWin`.
 * Re-maps `Symbol.hasInstance` checking to prevent type inference failures
 * caused by instances created in the host vs the sandbox.
 * @param iframeWin The iframe's Window object.
 */
function patchWindowGlobalConstructor(iframeWin: Window & typeof globalThis): void {
  protoMap.set(iframeWin.Object.prototype, true);

  globalConstructors.forEach((apiName) => {
    try {
      // Object and Array literals (e.g. `{}`, `[]`) created inside the sandbox will inherently
      // inherit from the iframe's native Object.prototype and Array.prototype.
      // Even if we override the global constructors (iframeWin.Object = window.Object),
      // the JS engine still binds literals to the original iframe prototypes.
      // Therefore, we must manually copy host methods to the sandbox prototypes to ensure
      // they behave exactly like host objects and arrays.
      if (['Object', 'Array'].includes(apiName)) {
        const rawPrototype = (window as any)[apiName].prototype;
        const copyPrototype = (iframeWin as any)[apiName].prototype;
        const keys = Reflect.ownKeys(rawPrototype);
        keys.forEach((key) => {
          if (
            (typeof key !== 'string' || !(key.startsWith('__') || key === 'constructor')) &&
            typeof rawPrototype[key] === 'function'
          ) {
            const descriptor = Object.getOwnPropertyDescriptor(rawPrototype, key);
            if (descriptor) {
              Object.defineProperty(copyPrototype, key, descriptor);
            }
          }
        });
      }

      if (apiName === 'Object') {
        (iframeWin.Object as any)[ObjectSymbol] = true;
      }
      Object.setPrototypeOf((iframeWin as any)[apiName].prototype, (window as any)[apiName].prototype);
    } catch {
      // ignore
    }

    (iframeWin as any)[apiName] = (window as any)[apiName];
  });

  const patchHasInstance = (target: any, NativeConstructor: any, sym?: symbol) => {
    try {
      Object.defineProperty(target, Symbol.hasInstance, {
        value(obj: any): boolean {
          return !!(
            originInsOf.call(NativeConstructor, obj) || (sym ? obj?.constructor?.[sym] : originInsOf.call(target, obj))
          );
        },
      });
    } catch {
      /* ignore */
    }
  };

  (iframeWin.Function as any)[FuncSymbol] = true;
  (iframeWin.Function as any)[ObjectSymbol] = true;
  (iframeWin.RegExp as any)[RegSymbol] = true;
  (iframeWin.Promise as any)[PromiseSymbol] = true;

  // Patch iframe window constructors
  patchHasInstance(iframeWin.Function, Function);
  patchHasInstance(iframeWin.RegExp, RegExp, RegSymbol);
  patchHasInstance(iframeWin.Promise, Promise, PromiseSymbol);

  // Patch main window constructors
  patchHasInstance(Object, Object, ObjectSymbol);
  patchHasInstance(RegExp, RegExp, RegSymbol);
  patchHasInstance(Function, Function, FuncSymbol);
  patchHasInstance(Promise, Promise, PromiseSymbol);
}

/**
 * Preserves the pristine methods from the iframe window before patching them.
 */
function saveWindowGlobals(iframeWin: Window & typeof globalThis): void {
  (iframeWin as any).RAW_ADDEVENTLISTENER = iframeWin.addEventListener;
  (iframeWin as any).RAW_REMOVEEVENTLISTENER = iframeWin.removeEventListener;
  (iframeWin as any).RAW_DISPATCHEVENT = iframeWin.dispatchEvent;
}

// Variables intrinsic to the iframe lifecycle that must NOT be proxied to the host.
// Proxying these objects could inadvertently expose the main thread or break evaluation contexts.
const useRawIframeVar = new Set([
  'globalThis',
  'self',
  'undefined',
  'eval',
  'NaN',
  'atob',
  'btoa',
  'JSON',
  'console',
  'Infinity',
  'Math',
  'setTimeout',
  'clearTimeout',
  'setInterval',
  'clearInterval',
  'queueMicrotask',
  'MessageChannel',
  'isFinite',
  'isNaN',
  'parseFloat',
  'parseInt',
  'decodeURI',
  'decodeURIComponent',
  'encodeURI',
  'encodeURIComponent',
  'structuredClone',
  'FinalizationRegistry',
  'Array',
  'ArrayBuffer',
  'BigInt',
  'BigInt64Array',
  'BigUint64Array',
  'Boolean',
  'DataView',
  'Date',
  'Error',
  'EvalError',
  'Float32Array',
  'Float64Array',
  'Function',
  'Int16Array',
  'Int32Array',
  'Int8Array',
  'Map',
  'Number',
  'Object',
  'Promise',
  'Proxy',
  'RangeError',
  'ReferenceError',
  'RegExp',
  'Set',
  'String',
  'Symbol',
  'SyntaxError',
  'TypeError',
  'Uint16Array',
  'Uint32Array',
  'Uint8Array',
  'Uint8ClampedArray',
  'URIError',
  'WeakMap',
  'WeakRef',
  'WeakSet',
  'WebSocket',
  'Worker',
  'SharedWorker',
]);

/**
 * Monkey-patches the `iframeWindow` to intercept global accesses and modifications.
 * Newly assigned variables are cached locally in the iframe and never reach the host window.
 *
 * @param iframeWin The window scope of the isolated iframe.
 * @returns A cleanup function to restore the host environment.
 */
export function patchWindow(iframeWin: Window & typeof globalThis): () => void {
  const windowKeys = Reflect.ownKeys(window);

  // Sort keys manually to distinguish between event handlers and data properties
  const windowEventsKeys: string[] = [];
  const windowNoneEventKeys: (string | symbol)[] = [];
  windowKeys.forEach((k) => {
    if (typeof k === 'string' && k.startsWith('on')) {
      windowEventsKeys.push(k);
    } else {
      windowNoneEventKeys.push(k);
    }
  });

  // Filter properties to map over. Important: Numeric keys must be explicitly excluded
  // to prevent browser-level 'Accessor Property' errors natively thrown by Window objects.
  const windowConfigurableKeys = windowNoneEventKeys.filter(
    (k) =>
      (typeof k === 'symbol' || (k && isNaN(Number(k)))) &&
      !useRawIframeVar.has(k as string) &&
      Object.getOwnPropertyDescriptor(window, k)?.configurable === true,
  );

  const { dispatchEvent, addEventListener, removeEventListener, stopAndClear } = proxyEventEffect(window, iframeWin);

  saveWindowGlobals(iframeWin);
  patchWindowGlobalConstructor(iframeWin);

  // Apply Proxy behavior to all allowed configurations
  windowConfigurableKeys.forEach((varName) => {
    let changed = false;
    let localValue: any;

    Object.defineProperty(iframeWin, varName, {
      configurable: true,
      get() {
        if (changed) return localValue;
        return getTargetValue(window, varName);
      },
      set(v) {
        changed = true;
        localValue = v;
        return true;
      },
    });
  });

  // Proxy UI and user interaction events (like 'onclick', 'onmessage')
  // to map onto the real standard window while saving references for cleanup.
  const eventMap: Record<string, any> = {};
  windowEventsKeys.forEach((eventName: string) => {
    Object.defineProperty(iframeWin, eventName, {
      set(v: any) {
        eventMap[eventName] = v;
        (window as any)[eventName] = v;
      },
      get() {
        return (window as any)[eventName];
      },
    });
  });

  Object.assign(iframeWin, { dispatchEvent, addEventListener, removeEventListener });

  /**
   * Reverts all patches safely. Triggers event cleanup and
   * nullifies isolated variable closures.
   */
  return () => {
    stopAndClear();
    windowEventsKeys.forEach((eventName: string) => {
      if ((window as any)[eventName] === eventMap[eventName]) {
        (window as any)[eventName] = null;
      }
    });

    windowConfigurableKeys.forEach((key) => {
      try {
        Object.defineProperty(iframeWin, key, { value: undefined, get: () => undefined, set: () => undefined });
      } catch {
        // ignore gracefully if object froze or locked
      }
    });
  };
}
