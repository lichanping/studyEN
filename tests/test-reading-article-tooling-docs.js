const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const rootDir = path.resolve(__dirname, "..");

function readWorkspaceFile(relPath) {
    return fs.readFileSync(path.join(rootDir, relPath), "utf8");
}

function testPrepareArticleFetcherShouldBeDocumentedAndReusable() {
    const scriptPath = path.join(rootDir, "scripts/fetch_course_prepare_articles.js");
    assert.ok(fs.existsSync(scriptPath), "full prepare txt fetcher script should be checked in");

    const help = execFileSync(process.execPath, [scriptPath, "--help"], { encoding: "utf8" });
    assert.ok(help.includes("CustomerQueryCourseBookPrepareByCourseBookId"), "help should identify the full prepare endpoint");
    assert.ok(help.includes("LXLL_TOKEN_C"), "help should explain token env var usage");
    assert.ok(help.includes("--output-folder"), "help should document output folder option");
}

function testHtmlToTextShouldStripZeroWidthCharacters() {
    const { htmlToText } = require("../scripts/fetch_course_prepare_articles.js");
    const html = "<p>第一段\u200b段落大意：</p><p>\u200b短语总结：\ufeff</p><p>come\u200c to\u200d mind\u2060</p>";
    assert.strictEqual(htmlToText(html), "第一段段落大意：\n短语总结：\ncome to mind");
}

function testReadmeShouldDescribeTxtAndMp3GenerationCommands() {
    const readme = readWorkspaceFile("README.md");
    assert.ok(
        readme.includes("node scripts/fetch_course_prepare_articles.js"),
        "README should document the full prepare txt generation script"
    );
    assert.ok(
        readme.includes("bash scripts/generate_article_audio.sh"),
        "README should document the existing mp3 generation script"
    );
    assert.ok(
        readme.includes("build:reading-manifest"),
        "README should remind maintainers to rebuild the reading manifest"
    );
    assert.ok(
        readme.includes("MP3 只朗读英文正文"),
        "README should define English-only article audio as the project standard"
    );
}

function run() {
    testPrepareArticleFetcherShouldBeDocumentedAndReusable();
    testReadmeShouldDescribeTxtAndMp3GenerationCommands();
    testHtmlToTextShouldStripZeroWidthCharacters();
    console.log("test-reading-article-tooling-docs passed");
}

run();
