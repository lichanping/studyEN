const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { test } = require("node:test");

function readWorkspaceFile(relPath) {
    return fs.readFileSync(path.resolve(__dirname, "..", relPath), "utf8");
}

function testIndexShouldUseReadingArticleEntry() {
    const html = readWorkspaceFile("index.html");
    assert.ok(html.includes('id="navigateToReadingArticlePage"'), "index should expose reading article button");
    assert.ok(html.includes("reading-articles/index.html"), "index should navigate to reading-articles folder page");
    assert.ok(!html.includes('id="navigateToPlayPage"'), "play button id should be removed from index");
}

function testReadingArticlesFolderShouldContainEntryFiles() {
    const html = readWorkspaceFile("reading-articles/index.html");
    const script = readWorkspaceFile("reading-articles/script.js");
    assert.ok(html.includes('../commonFunctions.js?v=20260903-1'), "reading login check should use the root-login fix");
    assert.ok(html.includes('src="library.js?v=20260606-3"'), "reading library cache version should include the new album");
    assert.ok(script.includes('const AUDIO_ASSET_VERSION = "20260903-1"'), "updated MP3 files should bypass stale browser caches");
    assert.ok(/src="script\.js\?v=\d/.test(html), "reading-articles page should use folder-local script");
    assert.ok(/href="style\.css\?v=\d/.test(html), "reading-articles page should use folder-local style");
    assert.ok(html.includes("checkLoginStatus"), "reading-articles page should be protected by login status check");
    assert.ok(html.includes('id="article-picker"'), "mobile article picker should be present for quick selection");
    assert.ok(!html.includes('id="reading-progress"'), "reading progress bar should be removed from reading page");
}

function testReadingArticlesListShouldUseResponsiveSelectionLayout() {
    const css = readWorkspaceFile("reading-articles/style.css");
    assert.ok(
        /\.article-list-panel[\s\S]*height:\s*calc\(100vh\s*-\s*210px\)/.test(css),
        "PC article list panel should fill the available viewport height"
    );
    assert.ok(
        /\.article-list[\s\S]*max-height:\s*none/.test(css),
        "PC article list should not be capped to a short fixed vh height"
    );
    assert.ok(
        /\.article-picker[\s\S]*display:\s*none/.test(css),
        "article picker should be hidden on desktop"
    );
    assert.ok(
        /@media \(max-width:\s*900px\)[\s\S]*\.article-picker[\s\S]*display:\s*block/.test(css),
        "article picker should be available on mobile"
    );
}

function run() {
    testIndexShouldUseReadingArticleEntry();
    testReadingArticlesFolderShouldContainEntryFiles();
    testReadingArticlesListShouldUseResponsiveSelectionLayout();
    console.log("test-reading-articles-page-regression passed");
}

run();

test("M2 audio loops the shared article without autoplay, muting or new UI", () => {
    const html = readWorkspaceFile("reading-articles/shared.html");
    const audio = html.match(/<audio\b[^>]*id="article-audio"[^>]*>/)?.[0];
    assert.ok(audio && /\sloop(?:\s|>)/.test(audio), "shared audio should default to native single-article looping");
    assert.ok(!/\s(?:autoplay|muted)(?:\s|=|>)/.test(audio), "opening a share must not autoplay or mute it");
    const panel = html.match(/<section class="reader-panel shared-panel">([\s\S]*?)<\/section>/)?.[1];
    assert.deepEqual(
        [...panel.matchAll(/<([a-z][a-z0-9]*)\b/g)].map((match) => match[1]),
        ["h2", "audio", "pre"],
        "M2 must retain its existing title, native player and content only"
    );
});

test("schedule reading-article entry navigates to the library without replacing reading class", () => {
    const html = readWorkspaceFile("schedule.html");
    assert.match(html, /id="navigateToReadClass"[^>]*>阅读课<\/button>\s*<button id="navigateToReadingArticlePage"[^>]*>阅读文章<\/button>/);
    const handler = html.match(/document\.getElementById\("navigateToReadingArticlePage"\)\.addEventListener\("click", \(\) => \{([\s\S]*?)\}\);/);
    assert.ok(handler, "new entry should have a click handler");
    const window = { location: { href: "schedule.html" } };
    vm.runInNewContext(handler[1], { window });
    assert.equal(new URL(window.location.href, "https://example.test/schedule.html").pathname, "/reading-articles/index.html");
    const menu = html.match(/#button-container\s*\{([^}]+)\}/)[1];
    assert.match(menu, /flex-wrap:\s*wrap/, "navigation should wrap rather than overflow narrow screens");
    assert.match(menu, /max-width:\s*100%/, "navigation should stay within the page width");
});
