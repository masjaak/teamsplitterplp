async (page) => {
  const root = "/Users/masjak/Developer/teamsplitterplp-landing-a/qa/landing-v02";
  const html =
    '<!doctype html><html lang="id"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>PLP presentation QA</title><script type="module">import RefreshRuntime from "/@react-refresh";RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;</script><script type="module" src="/@vite/client"></script></head><body><div id="qa-root"></div><script type="module" src="/qa/landing-v02/preview.tsx"></script></body></html>';
  await page.unroute("**/qa/landing-v02/preview.html");
  await page.route("**/qa/landing-v02/preview.html", (route) =>
    route.fulfill({ contentType: "text/html", body: html }),
  );

  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });

  const widths = [375, 390, 430, 768, 1440, 1920];
  const responsive = [];
  for (const width of widths) {
    await page.setViewportSize({ width, height: width === 768 ? 1024 : width < 768 ? 844 : 1000 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("http://127.0.0.1:5194/qa/landing-v02/preview.html", {
      waitUntil: "domcontentloaded",
    });
    await page.waitForSelector("#gallery .plp-photo-stage");
    await page.evaluate(() => document.fonts.ready);
    if (width === 390 || width === 1440) {
      await page.locator("#gallery").scrollIntoViewIfNeeded();
      await page.waitForTimeout(180);
      await page.locator("#gallery .plp-photo-stage").screenshot({
        path: `${root}/screenshots/gallery-${width}-normal.png`,
      });
      await page.locator("#gallery .plp-photo-selectors").screenshot({
        path: `${root}/screenshots/gallery-nav-${width}.png`,
      });
    }
    responsive.push(
      await page.evaluate(() => {
        const section = document.querySelector("#gallery");
        const stage = section.querySelector(".plp-photo-stage");
        const heading = section.querySelector("#gallery-title");
        const selectors = section.querySelector(".plp-photo-selectors");
        const headingBox = heading.getBoundingClientRect();
        const selectorBox = selectors.getBoundingClientRect();
        const stageBox = stage.getBoundingClientRect();
        return {
          width: innerWidth,
          documentWidth: document.documentElement.scrollWidth,
          stageWidth: Math.round(stageBox.width),
          stageHeight: Math.round(stageBox.height),
          stageIsFullBleed:
            Math.abs(stageBox.left) < 1 && Math.abs(stageBox.width - innerWidth) < 1,
          headingInsideStage: stage.contains(heading),
          selectorsBelowHeading: selectorBox.top >= headingBox.bottom,
          selectorsInsideStage: stage.contains(selectors),
          titleCaptionCount: section.querySelectorAll(".plp-photo-story figcaption").length,
          scrollDriven: section.querySelector(".plp-photo-track").dataset.scrollDriven,
        };
      }),
    );
  }

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("http://127.0.0.1:5194/qa/landing-v02/preview.html", {
    waitUntil: "domcontentloaded",
  });
  await page.waitForSelector("#gallery .plp-photo-selectors button");
  await page.locator("#gallery").scrollIntoViewIfNeeded();
  await page.evaluate(() => {
    const track = document.querySelector("#gallery .plp-photo-track");
    window.scrollTo(0, track.getBoundingClientRect().top + window.scrollY);
  });
  await page.waitForFunction(
    () => document.querySelector("#gallery .plp-photo-track").dataset.scrollDriven === "true",
  );
  await page.waitForFunction(() =>
    document
      .querySelector('#gallery .plp-photo-selectors button[aria-pressed="true"] strong')
      ?.textContent.includes("Cerita A"),
  );
  await page.waitForTimeout(360);

  await page
    .locator("#gallery .plp-photo-story:not(.is-hidden) .plp-photo-placeholder")
    .evaluate((element) => {
      element.style.backgroundColor = "#31415a";
      element.textContent = "";
    });
  await page.locator("#gallery .plp-photo-selectors button").nth(1).click();
  await page.waitForFunction(
    () => document.querySelectorAll("#gallery .plp-photo-story").length === 2,
  );
  await page
    .locator("#gallery .plp-photo-story.is-entering .plp-photo-placeholder")
    .evaluate((element) => {
      element.style.backgroundColor = "#94643f";
      element.textContent = "";
    });
  await page.waitForTimeout(120);
  const transition = await page.evaluate(() =>
    [...document.querySelectorAll("#gallery .plp-photo-story")].map((story) => ({
      state: story.className,
      animation: getComputedStyle(story).animationName,
      opacity: getComputedStyle(story).opacity,
    })),
  );
  await page.screenshot({ path: `${root}/screenshots/gallery-transition-1440-qa-swatch.png` });
  await page.waitForTimeout(240);
  await page.locator("#gallery .plp-photo-stage").screenshot({
    path: `${root}/screenshots/gallery-active-1440.png`,
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:5194/qa/landing-v02/preview.html", {
    waitUntil: "domcontentloaded",
  });
  await page.waitForSelector("#gallery .plp-photo-selectors button");
  await page.locator("#gallery").scrollIntoViewIfNeeded();
  await page.locator("#gallery .plp-photo-selectors button").nth(1).click();
  await page.waitForFunction(
    () =>
      document.querySelectorAll('#gallery .plp-photo-selectors button[aria-pressed="true"]')
        .length === 1,
  );
  await page.waitForTimeout(360);
  await page.locator("#gallery .plp-photo-stage").screenshot({
    path: `${root}/screenshots/gallery-active-390.png`,
  });

  await page.locator("#gallery .plp-photo-selectors button").first().focus();
  await page.keyboard.press("Tab");
  const keyboardFocus = await page.evaluate(() => {
    const active = document.activeElement;
    return {
      text: active.textContent.trim(),
      focusVisible: active.matches(":focus-visible"),
      outlineWidth: getComputedStyle(active).outlineWidth,
    };
  });
  await page.keyboard.press("Enter");
  const keyboardSelection = await page
    .locator('#gallery .plp-photo-selectors button[aria-pressed="true"]')
    .innerText();

  const touchClient = await page.context().newCDPSession(page);
  await touchClient.send("Emulation.setTouchEmulationEnabled", {
    enabled: true,
    maxTouchPoints: 1,
  });
  await page.evaluate(() => {
    document.addEventListener("pointerdown", (event) => {
      window.__plpPointerType = event.pointerType;
    });
  });
  const touchTarget = page.locator("#gallery .plp-photo-selectors button").first();
  const touchBox = await touchTarget.boundingBox();
  await touchClient.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: touchBox.x + touchBox.width / 2, y: touchBox.y + touchBox.height / 2 }],
  });
  await touchClient.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForFunction(
    () =>
      window.__plpPointerType === "touch" &&
      document
        .querySelector('#gallery .plp-photo-selectors button[aria-pressed="true"] strong')
        ?.textContent.includes("Cerita A"),
  );
  const touch = await page.evaluate(() => ({
    pointerType: window.__plpPointerType,
    selected: document.querySelector(
      '#gallery .plp-photo-selectors button[aria-pressed="true"] strong',
    )?.textContent,
    navIsHorizontallyScrollable:
      document.querySelector("#gallery .plp-photo-selectors").scrollWidth >
      document.querySelector("#gallery .plp-photo-selectors").clientWidth,
  }));
  await touchClient.detach();

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("http://127.0.0.1:5194/qa/landing-v02/preview.html", {
    waitUntil: "domcontentloaded",
  });
  await page.waitForSelector("#gallery .plp-photo-story");
  const reducedMotion = await page.evaluate(() => ({
    scrollDriven: document.querySelector("#gallery .plp-photo-track").dataset.scrollDriven,
    animation: getComputedStyle(document.querySelector("#gallery .plp-photo-story")).animationName,
    mediaMatches: matchMedia("(prefers-reduced-motion: reduce)").matches,
  }));

  return {
    responsive,
    transition,
    keyboardFocus,
    keyboardSelection,
    touch,
    reducedMotion,
    pageErrors,
    consoleErrors,
  };
};
