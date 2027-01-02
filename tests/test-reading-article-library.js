const assert = require("assert");
const fs = require("fs");
const path = require("path");
const {
    ALBUM_CONFIG,
    buildAlbumTabs,
    buildArticleEntries,
    buildShareUrl,
    filterArticles,
    buildProgressKey,
    getNextArticleTitle,
    shouldEnableContinuousPlay,
} = require("../reading-articles/library.js");

function testBuildAlbumTabsShouldExposeConfiguredAlbumsWithAbbr() {
    const tabs = buildAlbumTabs(ALBUM_CONFIG);
    assert.strictEqual(tabs.length, 9);
    assert.deepStrictEqual(tabs.map((item) => item.abbr), ["JD", "SW", "R20", "R50", "W25", "CJ", "ZK", "WC", "GY"]);

    const newsClozeAlbum = tabs.find((item) => item.id === "advNewsCloze16");
    assert.ok(newsClozeAlbum, "高阶时文完形填空16篇 album should be exposed");
    assert.strictEqual(newsClozeAlbum.title, "高阶时文完形填空16篇");
    assert.strictEqual(newsClozeAlbum.folder, "user_data/!【5.0】高阶一段-时文阅读_完形填空_16篇");

    const nineSectionAlbum = tabs.find((item) => item.id === "nineSection");
    assert.ok(nineSectionAlbum, "九段衔接阅读精选 album should be exposed");
    assert.strictEqual(nineSectionAlbum.title, "九段衔接阅读精选");
    assert.strictEqual(nineSectionAlbum.folder, "user_data/!【定制】九段衔接阅读精选");

    const advancedAlbum = tabs.find((item) => item.id === "adv20");
    assert.ok(advancedAlbum, "高级中阶阅读20篇 album should be exposed");
    assert.strictEqual(advancedAlbum.title, "高级中阶阅读20篇");
    assert.strictEqual(advancedAlbum.folder, "user_data/!【5.0】【高级】-中阶-阅读20篇");

    const clozeAlbum = tabs.find((item) => item.id === "midCloze25");
    assert.ok(clozeAlbum, "中阶完形填空25篇 album should be exposed");
    assert.strictEqual(clozeAlbum.title, "中阶完形填空25篇");
    assert.strictEqual(clozeAlbum.folder, "user_data/!【5.0】【中级】-中阶-分级阅读_完形填空_25篇");

    const earlyAlbum = tabs.find((item) => item.id === "early50");
    assert.ok(earlyAlbum, "初阶阅读50篇 album should be exposed");
    assert.strictEqual(earlyAlbum.title, "初阶阅读50篇");
    assert.strictEqual(earlyAlbum.folder, "user_data/!【5.0】【中级】-初阶-阅读50篇");
}

function testBuildArticleEntriesShouldKeepOnlyTxtAudioPairsAndSortByChapter() {
    const album = {
        id: "mid50",
        folder: "user_data/!【5.0】【中级】-中阶-阅读50篇",
    };

    const entries = buildArticleEntries(album, {
        textFiles: [
            "user_data/!【5.0】【中级】-中阶-阅读50篇/Chapter 10 B.txt",
            "user_data/!【5.0】【中级】-中阶-阅读50篇/Chapter 2 A.txt",
            "user_data/!【5.0】【中级】-中阶-阅读50篇/Chapter 11 C.txt",
        ],
        audioFiles: [
            "user_data/!【5.0】【中级】-中阶-阅读50篇/audio/Chapter 11 C.mp3",
            "user_data/!【5.0】【中级】-中阶-阅读50篇/audio/Chapter 2 A.mp3",
        ],
    });

    assert.deepStrictEqual(entries.map((item) => item.title), [
        "Chapter 2 A",
        "Chapter 11 C",
    ]);
}

function testManifestShouldIncludeAllMidClozeArticles() {
    const manifestPath = path.resolve(__dirname, "../reading-articles/manifest.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const album = manifest.albums.find((item) => item.id === "midCloze25");

    assert.ok(album, "中阶完形填空25篇 should be present in manifest");
    assert.strictEqual(album.count, 25);
    assert.deepStrictEqual(album.articles.map((item) => item.order), Array.from({ length: 25 }, (_, index) => index + 1));
}

function testManifestShouldIncludeAllAdvancedReadingArticles() {
    const manifestPath = path.resolve(__dirname, "../reading-articles/manifest.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const album = manifest.albums.find((item) => item.id === "adv20");

    assert.ok(album, "高级中阶阅读20篇 should be present in manifest");
    assert.strictEqual(manifest.albums[2].id, "adv20");
    assert.strictEqual(album.count, 20);
    assert.deepStrictEqual(album.articles.map((item) => item.order), Array.from({ length: 20 }, (_, index) => index + 1));
}

function testManifestShouldPinNineSectionAlbumFirst() {
    const manifestPath = path.resolve(__dirname, "../reading-articles/manifest.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const album = manifest.albums[0];

    assert.strictEqual(album.id, "nineSection", "九段衔接阅读精选 should be the first tab");
    assert.strictEqual(album.count, 8);
    assert.deepStrictEqual(album.articles.map((item) => item.order), Array.from({ length: 8 }, (_, index) => index + 1));
    assert.ok(album.articles.every((item) => item.audioPath), "every article should have an MP3");
}

function testManifestShouldIncludeAllAdvancedNewsClozeArticles() {
    const manifestPath = path.resolve(__dirname, "../reading-articles/manifest.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const album = manifest.albums[1];

    assert.strictEqual(album.id, "advNewsCloze16", "高阶时文完形填空16篇 should follow the pinned nine-section tab");
    assert.strictEqual(album.count, 16);
    assert.deepStrictEqual(album.articles.map((item) => item.order), Array.from({ length: 16 }, (_, index) => index + 1));
    assert.ok(album.articles.every((item) => item.audioPath), "every article should have an MP3");
}

function testBuildShareUrlShouldAttachAlbumAndArticle() {
    const url = buildShareUrl("https://example.com/reading-articles/index.html", {
        album: "mid50",
        article: "Chapter 2 A",
    });

    assert.strictEqual(
        url,
        "https://example.com/reading-articles/index.html?album=mid50&article=Chapter+2+A"
    );
}

function testFilterArticlesShouldMatchTitleCaseInsensitive() {
    const result = filterArticles([
        { title: "Chapter 2 Healthy" },
        { title: "Hydrogen-Powered Trains" },
        { title: "Lantern Festival" },
    ], "hYdRo");

    assert.deepStrictEqual(result.map((item) => item.title), ["Hydrogen-Powered Trains"]);
}

function testBuildProgressKeyShouldBeStable() {
    assert.strictEqual(buildProgressKey("mid50", "Chapter 2 A"), "mid50::Chapter 2 A");
}

function testGetNextArticleTitleShouldLoopWithinAlbum() {
    const titles = [
        { title: "A" },
        { title: "B" },
        { title: "C" },
    ];

    assert.strictEqual(getNextArticleTitle(titles, "A"), "B");
    assert.strictEqual(getNextArticleTitle(titles, "C"), "A");
}

function testShouldEnableContinuousPlayShouldDependOnSearchQuery() {
    assert.strictEqual(shouldEnableContinuousPlay(""), true);
    assert.strictEqual(shouldEnableContinuousPlay("   "), true);
    assert.strictEqual(shouldEnableContinuousPlay("chapter"), false);
}

function run() {
    testBuildAlbumTabsShouldExposeConfiguredAlbumsWithAbbr();
    testBuildArticleEntriesShouldKeepOnlyTxtAudioPairsAndSortByChapter();
    testManifestShouldIncludeAllMidClozeArticles();
    testManifestShouldIncludeAllAdvancedReadingArticles();
    testManifestShouldPinNineSectionAlbumFirst();
    testManifestShouldIncludeAllAdvancedNewsClozeArticles();
    testBuildShareUrlShouldAttachAlbumAndArticle();
    testFilterArticlesShouldMatchTitleCaseInsensitive();
    testBuildProgressKeyShouldBeStable();
    testGetNextArticleTitleShouldLoopWithinAlbum();
    testShouldEnableContinuousPlayShouldDependOnSearchQuery();
    console.log("test-reading-article-library passed");
}

run();
