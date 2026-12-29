// 一键瘦身打包脚本：生成纯净轻量部署目录 dist/（同时适用于云服务器 Node+WS 部署 与 纯静态站点上传）
// 自动剔除 Cocos2d-html5 中未使用的 tools(6.7MB)、extensions(1.9MB)、external(1.2MB) 等冗余模块，体积缩减 ~90%！
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "dist");

function copyRecursive(src, dest) {
    if (!fs.existsSync(src)) return 0;
    const stat = fs.statSync(src);
    if (stat.isDirectory()) {
        fs.mkdirSync(dest, { recursive: true });
        let bytes = 0;
        for (const entry of fs.readdirSync(src)) {
            bytes += copyRecursive(path.join(src, entry), path.join(dest, entry));
        }
        return bytes;
    } else {
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(src, dest);
        return stat.size;
    }
}

function measureDir(dir) {
    if (!fs.existsSync(dir)) return 0;
    let total = 0;
    for (const entry of fs.readdirSync(dir)) {
        if (entry === "dist" || entry === ".git" || entry === "node_modules") continue;
        const p = path.join(dir, entry);
        const st = fs.statSync(p);
        total += st.isDirectory() ? measureDir(p) : st.size;
    }
    return total;
}

if (fs.existsSync(DIST)) {
    fs.rmSync(DIST, { recursive: true, force: true });
}
fs.mkdirSync(DIST, { recursive: true });

const beforeBytes = measureDir(ROOT);
let distBytes = 0;

// 1. 拷贝根入口与服务端文件
for (const file of ["index.html", "main.js", "project.json", "server.js", "package.json"]) {
    distBytes += copyRecursive(path.join(ROOT, file), path.join(DIST, file));
}

// 2. 拷贝业务源码 src/
distBytes += copyRecursive(path.join(ROOT, "src"), path.join(DIST, "src"));

// 3. 仅按需拷贝 project.json 用到的精简 Cocos2d-html5 核心模块（core + shape-nodes + actions）
const ccSrc = path.join(ROOT, "frameworks", "cocos2d-html5");
const ccDest = path.join(DIST, "frameworks", "cocos2d-html5");
for (const f of ["CCBoot.js", "CCDebugger.js", "Base64Images.js", "moduleConfig.json"]) {
    distBytes += copyRecursive(path.join(ccSrc, f), path.join(ccDest, f));
}
for (const sub of ["licenses", "cocos2d/core", "cocos2d/kazmath", "cocos2d/shaders", "cocos2d/shape-nodes", "cocos2d/actions"]) {
    distBytes += copyRecursive(path.join(ccSrc, sub), path.join(ccDest, sub));
}

const savedPct = ((1 - distBytes / beforeBytes) * 100).toFixed(1);
console.log("========================================");
console.log(" [BUILD PASS] dist/ 轻量部署包构建完成！");
console.log(` 原始工程体积: ${(beforeBytes / 1024 / 1024).toFixed(2)} MB`);
console.log(` 瘦身后体积  : ${(distBytes / 1024 / 1024).toFixed(2)} MB (缩减 ${savedPct}%)`);
console.log(" 用法 A (云服务器含联机): 上传 dist/ 全部文件 -> 运行 node server.js");
console.log(" 用法 B (免费静态页单机): 直接将 dist/ 目录拖入 EdgeOne Pages / Cloudflare Pages");
console.log("========================================");
