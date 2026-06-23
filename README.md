# SUFE 选课页上财锐评跳转助手

Chrome Manifest V3 插件：在上财选课系统页面的教师姓名旁注入“锐评”按钮，点击后新标签页打开上财锐评查询结果。

## 当前实现状态

- 已实现：
  - 仅在 `sufe` 选课系统相关页面生效
  - 自动扫描教师姓名并注入按钮
  - 监听 SPA 动态刷新，避免按钮丢失
  - 去重注入，避免重复堆叠
  - 多教师文本拆分后分别生成按钮
  - 按锐评站真实机制提交 `POST /Detail/results.php`，字段 `searchterm`
  - 仅做本地 DOM 识别与跳转，不采集/上传数据
- 已按现场勘察锁定：
  - 教师节点优先匹配 `td.content[colspan=\"5\"]`
  - 锐评查询参数为 `searchterm`

## 目录结构

- `manifest.json`
- `src/content.js`
- `src/observer.js`
- `src/name_extract.js`
- `src/open_rating.js`
- `src/styles.css`
- `docs/notes.md`

## 安装方式
### 压缩包
1. 下载dist/sufe-myrating-helper-v0.1.0.zip
2. 解压
### 使用git
1. `git clone https://codeberg.org/Cecil/jump2rating.git`
2. 建议移除 `.git` , `README.md`, `dist/`

## 使用方式
1. 打开 Chrome `chrome://extensions/`
2. 打开右上角“开发者模式”
3. 点击“加载已解压的扩展程序”
4. 选择（解压后的）项目文件夹

## 效果

1. 登录上财选课系统并进入**课程列表页**，然后点击课程名称进入**课程详情页**
2. 教师姓名旁会出现“锐评”按钮
3. 点击按钮，即可在新标签页打开锐评查询

## 权限说明（最小化）

- `host_permissions`
  - `https://eams.sufe.edu.cn/*`
  - `https://*.sufe.edu.cn/eams/*`
- 不申请 `tabs`、`scripting` 等额外权限
- 不向任何第三方发送请求（仅浏览器打开目标链接）


