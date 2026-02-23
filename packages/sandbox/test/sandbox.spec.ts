import { test, expect } from '@playwright/test';

declare global {
  interface Window {
    Sandbox: any;
    __PL_READY: boolean;
  }
}

test.describe('Plexo Sandbox E2E tests', () => {
  test.beforeEach(async ({ page }) => {
    page.on('console', (msg) => console.log('PAGE LOG:', msg.text()));
    page.on('pageerror', (err) => console.log('PAGE ERROR:', err.message));

    await page.goto('/test/fixture.html');
    await page.waitForFunction(() => window.__PL_READY === true);
  });

  test('should isolate global variables correctly', async ({ page }) => {
    const result = await page.evaluate(async () => {
      const sandbox = new window.Sandbox();
      await sandbox.init();

      sandbox.eval('window.isolatedVar = "hello sandbox";');
      const valInSandbox = sandbox.eval('window.isolatedVar');
      const valInHost = (window as any).isolatedVar;

      await sandbox.destroy();
      return { valInSandbox, valInHost };
    });

    expect(result.valInSandbox).toBe('hello sandbox');
    expect(result.valInHost).toBeUndefined();
  });

  test('should clear isolated global variables upon destroy', async ({ page }) => {
    const result = await page.evaluate(async () => {
      const sandbox = new window.Sandbox();
      await sandbox.init();

      sandbox.eval('window.temporaryVar = 42;');
      const activeValue = sandbox.eval('window.temporaryVar');

      await sandbox.destroy();

      return {
        activeValue,
        hostValueAfterDestroy: (window as any).temporaryVar,
      };
    });

    expect(result.activeValue).toBe(42);
    expect(result.hostValueAfterDestroy).toBeUndefined();
  });

  test('should proxy events and clear them upon destroy', async ({ page }) => {
    const result = await page.evaluate(async () => {
      const sandbox = new window.Sandbox();
      await sandbox.init();

      let hostCaught = false;
      const hostHandler = () => {
        hostCaught = true;
      };
      window.addEventListener('test-event', hostHandler);

      sandbox.eval(`
        window.addEventListener('test-event', function() {
          window.caught = true;
        });
        window.dispatchEvent(new Event('test-event'));
      `);

      const caughtInSandbox = sandbox.eval('window.caught');

      await sandbox.destroy();

      window.dispatchEvent(new Event('test-event'));

      return { caughtInSandbox, hostCaught };
    });

    expect(result.caughtInSandbox).toBe(true);
    expect(result.hostCaught).toBe(true);
  });

  test('should redirect child nodes appended via appendChild', async ({ page }) => {
    const result = await page.evaluate(async () => {
      const sandbox = new window.Sandbox();
      await sandbox.init();

      sandbox.eval(`
        var style = document.createElement('style');
        style.textContent = '.sandbox-test { color: red; }';
        document.head.appendChild(style);
      `);

      const styles = document.head.getElementsByTagName('style');
      const stylesArray = Array.from(styles);
      const injectedStyle = stylesArray.find((s) => s.textContent?.includes('sandbox-test'));
      const foundBeforeDestroy = !!injectedStyle;

      await sandbox.destroy();

      const stylesAfterDestroy = document.head.getElementsByTagName('style');
      const foundAfterDestroy = Array.from(stylesAfterDestroy).some((s) => s.textContent?.includes('sandbox-test'));

      return { foundBeforeDestroy, foundAfterDestroy };
    });

    expect(result.foundBeforeDestroy).toBe(true);
    expect(result.foundAfterDestroy).toBe(false);
  });

  test('should properly remove event listeners even with capture: true', async ({ page }) => {
    const result = await page.evaluate(async () => {
      const sandbox = new window.Sandbox();
      await sandbox.init();

      (window as any).triggerCount = 0;
      const handler = () => {
        (window as any).triggerCount++;
      };
      window.addEventListener('test-capture-outter-event', handler, { capture: true });

      sandbox.eval(`
                window.handler = function() {
                  window.dispatchEvent(new Event('test-capture-outter-event'));
                };
                // Bind the event in capture phase
                window.addEventListener('test-capture-inner-event', window.handler, { capture: true });
            `);

      // Dispatch once, it should trigger
      window.dispatchEvent(new Event('test-capture-inner-event'));
      const countBeforeDestroy = (window as any).triggerCount;

      // Destroy sandbox, which should properly match { capture: true } and remove the listener
      await sandbox.destroy();

      // Dispatch again, it should NOT trigger
      window.dispatchEvent(new Event('test-capture-inner-event'));
      const countAfterDestroy = (window as any).triggerCount;

      return { countBeforeDestroy, countAfterDestroy };
    });

    expect(result.countBeforeDestroy).toBe(1);
    expect(result.countAfterDestroy).toBe(1); // the count should not increase after destroy
  });

  test('should maintain reliable Array and Object prototype inference (instanceof)', async ({ page }) => {
    const result = await page.evaluate(async () => {
      const sandbox = new window.Sandbox();
      await sandbox.init();

      sandbox.eval(`
                window.testArray = [1, 2, 3];
                window.testObject = { a: 1 };
                
                // Inside the sandbox context, they must match the Sandbox's Array (which is mapped to the Host's Array in patchWindow)
                window.isArrayInside = window.testArray instanceof Array;
                window.isObjectInside = window.testObject instanceof Object;
            `);

      const testArray = sandbox.eval('window.testArray') as any;
      const testObject = sandbox.eval('window.testObject') as any;
      const isArrayInside = sandbox.eval('window.isArrayInside');
      const isObjectInside = sandbox.eval('window.isObjectInside');

      // Outside the sandbox (Host)
      const isArrayOutside = testArray instanceof Array;
      const isObjectOutside = testObject instanceof Object;

      await sandbox.destroy();

      return {
        isArrayInside,
        isObjectInside,
        isArrayOutside,
        isObjectOutside,
      };
    });

    expect(result.isArrayInside).toBe(true);
    expect(result.isObjectInside).toBe(true);
    expect(result.isArrayOutside).toBe(true);
    expect(result.isObjectOutside).toBe(true);
  });

  test('should strictly isolate multiple concurrent sandboxes', async ({ page }) => {
    const result = await page.evaluate(async () => {
      const sandboxA = new window.Sandbox();
      const sandboxB = new window.Sandbox();
      await sandboxA.init();
      await sandboxB.init();

      sandboxA.eval('window.sharedVar = "Value from A";');
      sandboxB.eval('window.sharedVar = "Value from B";');

      const valInA = sandboxA.eval('window.sharedVar');
      const valInB = sandboxB.eval('window.sharedVar');
      const valInHost = (window as any).sharedVar;

      await sandboxA.destroy();
      await sandboxB.destroy();

      return { valInA, valInB, valInHost };
    });

    expect(result.valInA).toBe('Value from A');
    expect(result.valInB).toBe('Value from B');
    expect(result.valInA).not.toBe(result.valInB);
    expect(result.valInHost).toBeUndefined();
  });

  test('should support native timers without Illegal Invocation errors', async ({ page }) => {
    const result = await page.evaluate(async () => {
      const sandbox = new window.Sandbox();
      await sandbox.init();

      // Using a Promise to wait for the async setTimeout execution in the Sandbox
      await new Promise<void>((resolve, reject) => {
        sandbox.eval(`
                    try {
                        window.setTimeout(function() {
                            window.timerSuccess = true;
                        }, 10);
                    } catch (e) {
                        window.timerError = e.message;
                    }
                `);

        setTimeout(() => {
          resolve();
        }, 50);
      });

      const timerSuccess = sandbox.eval('window.timerSuccess');
      const timerError = sandbox.eval('window.timerError');

      await sandbox.destroy();

      return { timerSuccess, timerError };
    });

    expect(result.timerError).toBeUndefined();
    expect(result.timerSuccess).toBe(true);
  });
});
