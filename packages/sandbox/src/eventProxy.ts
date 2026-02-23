/**
 * @file eventProxy.ts
 * @description Provides a side-effect proxy mechanism to intercept and record event listeners attached
 * to the global window or document. Ensures all registered listeners can be cleanly garbage-collected
 * and removed upon sandbox destruction to prevent memory leaks or host contamination.
 */

export interface EventProxyEffect {
  dispatchEvent: typeof window.dispatchEvent;
  addEventListener: typeof window.addEventListener;
  removeEventListener: typeof window.removeEventListener;
  stopAndClear: () => void;
}

// Internal interface to completely store the listener and its configuration options
interface EventListenerRecord {
  listener: EventListenerOrEventListenerObject;
  options?: boolean | AddEventListenerOptions | EventListenerOptions;
}

/**
 * Creates an event proxy that tracks listeners attached to a target.
 *
 * @param targetMap - The actual host target (like window or document) where listeners are physically registered.
 * @param proxyMap - Optional. The sandbox target (like iframeWindow) where methods should be mirrored.
 * @returns Object containing the intercepted event methods and a cleanup function.
 */
export function proxyEventEffect(targetMap: Window | Document, proxyMap?: Window | Document): EventProxyEffect {
  // Map to keep track of event types and their corresponding listeners with detailed options
  const eventListeners = new Map<string, EventListenerRecord[]>();

  // Helper function: standardizes the extraction of the `capture` flag from options
  // According to W3C specifications, if options is boolean, it represents capture; otherwise, read options.capture
  const getCapture = (options?: boolean | AddEventListenerOptions | EventListenerOptions): boolean => {
    if (typeof options === 'boolean') return options;
    if (typeof options === 'object' && options !== null) return !!options.capture;
    return false;
  };

  const addEventListener: typeof window.addEventListener = (
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ) => {
    if (!eventListeners.has(type)) {
      eventListeners.set(type, []);
    }
    const records = eventListeners.get(type)!;
    const isCapture = getCapture(options);

    // The native DOM only considers a binding as duplicate if BOTH the function AND the capture flag match exactly
    const isExist = records.some((r) => r.listener === listener && getCapture(r.options) === isCapture);

    if (!isExist) {
      records.push({ listener, options });
    }

    return targetMap.addEventListener(type, listener, options);
  };

  const removeEventListener: typeof window.removeEventListener = (
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | EventListenerOptions,
  ) => {
    const records = eventListeners.get(type);
    if (records) {
      const isCapture = getCapture(options);
      // Correctly match the capture flag to pinpoint and remove the exact listener from cache
      const index = records.findIndex((r) => r.listener === listener && getCapture(r.options) === isCapture);
      if (index !== -1) {
        records.splice(index, 1);
      }
    }

    return targetMap.removeEventListener(type, listener, options);
  };

  const dispatchEvent: typeof window.dispatchEvent = (event: Event) => {
    return targetMap.dispatchEvent(event);
  };

  // Safely mount bindings to the proxyMap (the iframe environment) if provided
  if (proxyMap) {
    Object.assign(proxyMap, {
      addEventListener,
      removeEventListener,
      dispatchEvent,
    });
  }

  /**
   * Cleans up all tracked event listeners from the target map.
   * Prevents lingering listeners bound by the sandbox from executing in the host context.
   */
  const stopAndClear = () => {
    eventListeners.forEach((records, type) => {
      // During unmounting, meticulously feed the original 'options' back into removeEventListener
      // This ensures exact matching regardless of whether the event was bound with capture, passive, or once flags
      records.forEach(({ listener, options }) => {
        targetMap.removeEventListener(type, listener, options);
      });
    });
    eventListeners.clear();
  };

  return {
    dispatchEvent,
    addEventListener,
    removeEventListener,
    stopAndClear,
  };
}
