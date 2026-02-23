/**
 * @fileoverview Sandbox Core Utilities
 *
 * This module provides essential utility functions and memory-safe caching mechanisms
 * used to maintain the integrity of the Plexo Iframe Sandbox.
 *
 * Key Responsibilities:
 * 1. Native API Proxying: Resolving 'Illegal invocation' errors by ensuring native
 *    methods (like setTimeout) maintain proper `this` binding when accessed from the proxy.
 * 2. Host Environment Protection: Utilizing WeakMaps to sniff and cache function states
 *    (e.g., bound functions, constructors) without mutating or polluting host prototypes.
 * 3. Lifecycle Helpers: Generating strict identifiers and cleanly halting iframe execution behaviors.
 */

const isBoundCache = new WeakMap<CallableFunction, boolean>();
const isConstructableCache = new WeakMap<any, boolean>();
const apiMap = new Map<string | symbol, WeakMap<object, object>>();

/**
 * Generates a random alphanumeric ID.
 * Useful for assigning unique identifiers to sandbox instances.
 * @returns A random 7-character string.
 */
export function generateId(): string {
  return Math.random().toString(36).substring(2, 9);
}

/**
 * Halts the default loading behavior of an iframe to prevent unwanted navigation
 * or execution of external resources, maintaining a pure execution environment.
 * @param iframeWindow - The Window object of the target iframe.
 */
export function stopIframeLoading(iframeWindow: Window): void {
  try {
    if (iframeWindow.stop) {
      iframeWindow.stop();
    } else {
      // Fallback for older browsers
      iframeWindow.document.execCommand('Stop');
    }
  } catch (e) {
    console.error('Failed to stop iframe loading:', e);
  }
}

/**
 * Copies all HTML attributes from one DOM element to another.
 * @param from - The source element to copy attributes from.
 * @param to - The target element to copy attributes to.
 */
export function copyAttributes(from: HTMLElement, to: HTMLElement): void {
  const attrs = from.getAttributeNames();
  attrs.forEach((attrName) => {
    const attrValue = from.getAttribute(attrName);
    if (attrValue !== null) {
      to.setAttribute(attrName, attrValue);
    }
  });
}

/**
 * Safely checks if an object has a specific property.
 * Used consistently across proxy interceptions.
 * @param o - The target object.
 * @param k - The property key to check.
 * @returns True if the property exists on the object.
 */
export const has = (o: object, k: string | symbol): boolean => Object.hasOwn(o, k);

/**
 * Determines if a given value is callable (a function).
 * @param fn - The value to check.
 * @returns True if the value is a function.
 */
export function isCallable(fn: unknown): boolean {
  return typeof fn === 'function';
}

/**
 * Determines if a function has already been bound to a specific context.
 * Uses a WeakMap to cache the result across operations without modifying host objects.
 * @param fn - The function to check.
 * @returns True if the function is a bound function.
 */
export function isBoundedFunction(fn: CallableFunction): boolean {
  if (isBoundCache.has(fn)) {
    return isBoundCache.get(fn)!;
  }
  const bounded = fn.name?.startsWith('bound ') && !has(fn, 'prototype');
  isBoundCache.set(fn, bounded);
  return bounded;
}

/**
 * Attempts to determine if a function is a genuine constructor (class or capitalized function)
 * rather than a standard callable function. Caches the result using a WeakMap.
 * @param fn - The function to evaluate.
 * @returns True if the function appears to be constructable via 'new'.
 */
export function isConstructable(fn: any): boolean {
  if (isConstructableCache.has(fn)) {
    return isConstructableCache.get(fn)!;
  }

  // Arrow functions cannot act as constructors (no prototype)
  if (!has(fn, 'prototype')) {
    isConstructableCache.set(fn, false);
    return false;
  }

  const constructor = fn.prototype?.constructor;
  const hasPrototypeMethods = constructor === fn && Object.getOwnPropertyNames(fn.prototype).length > 1;

  let constructable = hasPrototypeMethods;

  if (!hasPrototypeMethods) {
    const fnString = fn.toString();
    const classRegex = /^class\b/;

    // Explicit ES6 classes
    if (classRegex.test(fnString)) {
      constructable = true;
    } else {
      // Heuristic: Check if function relies on PascalCase convention.
      const isPascalCase = fn.name && /^[A-Z]/.test(fn.name);
      constructable = Boolean(isPascalCase);
    }
  }

  isConstructableCache.set(fn, constructable);
  return constructable;
}

/**
 * Core utility for proxying native host objects (like `window`).
 * It ensures that when calling native methods (e.g., `setTimeout`) from within the proxy,
 * the `this` context remains bound to the original target to prevent "Illegal invocation" errors.
 *
 * Uses a double-layered map (`apiMap`) to cache bound functions, ensuring that repeated
 * reads return the exact same function reference (crucial for `removeEventListener` matching).
 *
 * @param target - The original native object (e.g., the real Window or Document).
 * @param p - The property key being accessed.
 * @param ctx - Optional context to bind to, instead of the target itself.
 * @returns The original property value, properly bound if it's a native function.
 */
export function getTargetValue(target: any, p: string | symbol, ctx?: unknown): unknown {
  const value = target[p];
  if (
    isCallable(value) &&
    !isBoundedFunction(value as CallableFunction) &&
    !isConstructable(value as () => FunctionConstructor)
  ) {
    let fnMap = apiMap.get(p);
    if (!fnMap) {
      fnMap = new WeakMap<object, object>();
      apiMap.set(p, fnMap);
    }
    let boundValue = fnMap.get(target);
    if (boundValue) {
      return boundValue;
    }
    boundValue = Function.prototype.bind.call(value, ctx || target) as object;
    Object.setPrototypeOf(boundValue, value);
    if (has(value, 'prototype') && !has(boundValue, 'prototype')) {
      Object.defineProperty(boundValue, 'prototype', {
        value: value.prototype,
        enumerable: false,
        writable: true,
      });
    }
    fnMap.set(target, boundValue);
    return boundValue;
  }
  return value;
}
