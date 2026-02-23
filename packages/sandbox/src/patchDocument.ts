/**
 * @file patchDocument.ts
 * @description Isolates and tracks DOM manipulations made by the sandbox.
 * Re-routes iframe document creations and intercepts host document insertions
 * to ensure side-effects can be identified and garbage-collected upon sandbox destruction.
 */

import { proxyEventEffect } from './eventProxy';
import { getTargetValue } from './utils';

// Collect all methods and properties from the host Document and Node prototypes
const documentProtoKeys = Array.from(
  new Set(
    [...Reflect.ownKeys(Node.prototype), ...Reflect.ownKeys(Document.prototype)].filter(
      (e) => typeof e !== 'symbol',
    ) as string[],
  ),
);

export const CREATE_ELEMENT_TAG = Symbol('PlexoSandboxElem');

/**
 * Saves specific raw methods from the iframe's document before they are patched or overridden.
 * @param iframeWin The iframe Window object.
 */
function saveDocumentMethods(iframeWin: Window): void {
  const idoc = iframeWin.document;
  (iframeWin as any).RAW_CREATE_ELEMENT = idoc.createElement;
  (iframeWin as any).RAW_BODY = idoc.body;
  (iframeWin as any).RAW_HEAD = idoc.head;
}

/**
 * Recursively removes all DOM elements that were appended by the sandbox.
 * @param sandboxId The unique identifier of the sandbox instance.
 */
function removeSandboxAppendElements(sandboxId: string): void {
  const root = document.documentElement;

  function removeWithDFS(ele: Node): void {
    const children = Array.from(ele.childNodes);
    children.forEach((child) => {
      if ((child as any)[CREATE_ELEMENT_TAG] === sandboxId) {
        // Remove elements instantiated by the sandbox
        (child as Element).remove();
      } else {
        removeWithDFS(child);
      }
    });
  }

  removeWithDFS(root);
}

/**
 * Patches the iframe's document to intercept DOM manipulations and proxy them
 * to the host document while tagging them for cleanup.
 *
 * @param iframeWin The iframe's Window object.
 * @param sandboxId The unique ID of the sandbox instance.
 * @returns A cleanup function to restore changes.
 */
export function patchDocument(iframeWin: Window, sandboxId: string): () => void {
  const idoc = iframeWin.document;
  const { addEventListener, removeEventListener, dispatchEvent, stopAndClear } = proxyEventEffect(document);

  saveDocumentMethods(iframeWin);

  documentProtoKeys.forEach((keyName) => {
    if (keyName.startsWith('on')) return; // handled by general event map if needed

    Object.defineProperty(idoc, keyName, {
      configurable: true,
      get() {
        return getTargetValue(document, keyName);
      },
      set(v) {
        (document as any)[keyName] = v;
      },
    });
  });

  // Redirect createElement to document, but tagged
  Object.defineProperty(idoc, 'createElement', {
    configurable: true,
    writable: true,
    value(tagName: string, options?: ElementCreationOptions) {
      const rawCreateElement = (iframeWin as any).RAW_CREATE_ELEMENT;
      let elem: Element;

      if (tagName.toUpperCase() === 'SCRIPT' && rawCreateElement) {
        // Create SCRIPT natively inside the iframe document so it executes in the sandbox scope
        elem = rawCreateElement.call(idoc, tagName, options);
      } else {
        elem = document.createElement(tagName, options);
      }

      (elem as any)[CREATE_ELEMENT_TAG] = sandboxId;
      (elem as any).__sandbox_context = iframeWin;
      return elem;
    },
  });

  // Patch node appending on the host `document` prototype safely
  if (!(Node as any).__pathedForSandbox) {
    (Node as any).__pathedForSandbox = true;
    const { appendChild, insertBefore } = Node.prototype;

    const rewriteAppend = <T extends Node>(rawMethod: (...args: any[]) => any) => {
      return function (this: Node, newChild: T, refChild?: Node | null) {
        const creatorSandboxId = (newChild as any)[CREATE_ELEMENT_TAG];
        // Performance Guard:
        // 1. !creatorSandboxId: Bypass all normal rendering of the host application to prevent performance degradation.
        // 2. this !== document.body/head: Bypass normal closed-loop rendering within the sandbox's own local containers (e.g. div).
        // Strongly intercept ONLY when the sandbox attempts to mount top-level tags (like script/style/link) globally to body/head.
        if (!creatorSandboxId || (this !== document.body && this !== document.head)) {
          return rawMethod.call(this, newChild, refChild);
        }

        const element = newChild as unknown as HTMLElement;
        if (element.tagName) {
          switch (element.tagName.toUpperCase()) {
            case 'SCRIPT': {
              const sandboxContext = (element as any).__sandbox_context as any;
              if (sandboxContext) {
                const targetNode = this === document.body ? sandboxContext.RAW_BODY : sandboxContext.RAW_HEAD;
                if (targetNode) {
                  // Redirect sandbox script execution to the internal iframe.
                  // Since the host's refChild is meaningless here, we just append.
                  return targetNode.appendChild(element);
                }
              }
              return rawMethod.call(this, element, refChild);
            }
            case 'STYLE':
            case 'LINK': {
              // TODO: Dynamic Append Isolation
              // This switch branch is currently a complete passthrough placeholder (No-op).
              // If strict sandbox isolation is required in the future, rawMethod shouldn't be called directly.
              // Instead, STYLE should be intercepted here for Scoped CSS prefix conversion,
              // or SCRIPT should be intercepted to fetch the source code and execute it within the eval closure of iframeWin.
              const res = rawMethod.call(this, element, refChild);
              return res;
            }
          }
        }
        return rawMethod.call(this, newChild, refChild);
      };
    };

    Node.prototype.appendChild = rewriteAppend(appendChild);
    Node.prototype.insertBefore = rewriteAppend(insertBefore);
  }

  Object.assign(idoc, { addEventListener, removeEventListener, dispatchEvent });

  return () => {
    removeSandboxAppendElements(sandboxId);
    stopAndClear();
  };
}
