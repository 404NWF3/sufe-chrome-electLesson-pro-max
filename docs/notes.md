# 页面勘察记录

## 1. 选课页面教师 DOM 结构

### 已确认

- 选课系统为登录后 SPA 页面，列表会动态刷新。
- 教师姓名精确节点：`td.content[colspan="5"]`
- 单教师示例：`<td class="content" colspan="5">后藤隆幸</td>`
- 多教师示例：`<td class="content" colspan="5">黄学海,宋军澎</td>`
- 多教师分隔符至少包含英文逗号 `,`
- 页面可通过如下路径访问课程详情（`lesson.id` 唯一变化）：
  - `https://eams.sufe.edu.cn/eams/allTeachTaskSearch!info.action?removeBack=1&lesson.id=405192`

## 2. 页面加载方式

### 现状

- 未找到明显筛选/分页入口，暂未拿到重建 DOM 的直接证据。
- 仍按 SPA 场景保留 `MutationObserver` 增量扫描与去重注入。

## 3. 上财锐评查询机制

### 已确认

- 搜索入口：`https://sufe.myrating.cn/index.php`
- 提交目标：`https://sufe.myrating.cn/Detail/results.php`
- 请求方法：`POST`
- 表单字段：`searchterm=<教师名>`
- 结果页 URL 固定为 `results.php`，不体现查询参数。

## 4. 同名教师与消歧

### 已确认

- 从结果页可进入详情页：
  - `https://sufe.myrating.cn/Detail/tsearch.php?tid={唯一ID}`
- `tid` 为教师唯一标识，可用于同名教师消歧。

## 5. 跨域限制评估

### 当前选择

- 仅做跳转，不做跨域抓取。
- 插件通过当前页面构造并提交 POST 表单到锐评站，不读取响应内容。
- 当前方案不需要 `scripting`、`tabs`、`https://sufe.myrating.cn/*` 等额外权限。
