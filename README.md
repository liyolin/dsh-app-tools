# App tools

一个 DeepSeek Harness（DSH）Web 插件：在左侧栏「Linux 环境」下方新增
**命令行工具**、**私有文件**、**ADB 接入** 三个入口，让你无需 root 就能读写
本应用的私有目录，并能从 `adb` 管理这些文件。

**A DSH Web plugin adding a command line, a private-file manager and an
`adb` file-access endpoint for the Android DSH app — no root required.**

```bash
git clone https://github.com/liyolin/dsh-app-tools.git
```

然后在 Harness 里对 clone 下来的目录执行 `plugin_manager` 的 `install_bundle`，
target 指向该目录。`plugin_manager` 会把它 link 进当前 profile 并激活，不需要发布到 npm。
改动插件源码后（或首次安装后）如页面没更新，**重启一次 DSH** 让新模块生效。

## 三个侧栏入口

| 入口 | 作用 |
|---|---|
| 命令行工具 | 以本应用身份（与 DSH 引擎同 UID，无需 root）执行 Bionic shell 命令；保持 `cd`、记住历史；120 秒超时、可取消；无 TTY，交互式程序不可用 |
| 私有文件 | 浏览/预览/重命名/删除/新建文件夹/导出 `/data/data/com.dsharnessmobile.shell` 下的文件 |
| ADB 接入 | 显示访问令牌与 curl 命令，让 `adb shell` 通过 HTTP 接口管理同一批文件 |

### 私有文件

- 默认打开应用数据目录，快捷芯片：应用目录、files、home、incoming。
- 文本/图片直接预览；重命名遇到同名目标会拒绝；删除/重命名作用于符号链接本身而非目标。
- 「导出」把文件或文件夹复制到共享存储 `/sdcard/Download/dsh-out`（导出前确认），
  其他应用（MT 管理器、Termux 等）可直接读取。
- 所有路径都限定在应用私有目录内，访问不到其他应用的数据。

### ADB 接入

打开侧栏「ADB 接入」，页面显示接口地址、访问令牌（可复制、可重新生成）和常用 curl 命令。
在 `adb shell` 中直接用 `curl`（本机 `/system/bin/curl` 可用），请求头带：

```
x-dsh-app-tools-token: <ADB 接入页里的令牌>
```

也可在电脑上先 `adb forward tcp:4145 tcp:4145`，再访问 `127.0.0.1:4145`
（把示例里的 `/sdcard/Download/...` 换成本机路径）。

```sh
TOKEN='从「ADB 接入」页复制的令牌'
BASE='http://127.0.0.1:4145/api/app-tools'
HOME_DIR='/data/data/com.dsharnessmobile.shell/files/home'

# 列出目录
curl -s -H "x-dsh-app-tools-token: $TOKEN" "$BASE/fs/list?path=$HOME_DIR"

# 下载文件（原始字节）
curl -s -H "x-dsh-app-tools-token: $TOKEN" -o /sdcard/Download/pull.bin \
  "$BASE/fs/read?path=$HOME_DIR/FILE"

# 上传/覆盖文件（原始请求体；默认覆盖，加 ?overwrite=0 可改为存在时报错）
curl -s -X POST -H "x-dsh-app-tools-token: $TOKEN" \
  --data-binary @/sdcard/Download/push.bin \
  "$BASE/fs/write?path=$HOME_DIR/FILE"

# 新建文件夹 / 重命名 / 删除
curl -s -X POST -H "x-dsh-app-tools-token: $TOKEN" \
  -H 'content-type: application/json' \
  -d '{"path":"'$HOME_DIR'","name":"newdir"}' "$BASE/fs/mkdir"
curl -s -X POST -H "x-dsh-app-tools-token: $TOKEN" \
  -H 'content-type: application/json' \
  -d '{"path":"'$HOME_DIR'/a.txt","name":"b.txt"}' "$BASE/fs/rename"
curl -s -X POST -H "x-dsh-app-tools-token: $TOKEN" \
  -H 'content-type: application/json' \
  -d '{"path":"'$HOME_DIR'/a.txt"}' "$BASE/fs/delete"

# 导出到共享存储 /sdcard/Download/dsh-out
curl -s -X POST -H "x-dsh-app-tools-token: $TOKEN" \
  -H 'content-type: application/json' \
  -d '{"path":"'$HOME_DIR'/a.txt"}' "$BASE/fs/export"
```

## 接口一览

所有文件接口都限定在应用私有目录 `/data/data/com.dsharnessmobile.shell` 内。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/status` | 应用目录、home、快捷路径 |
| GET | `/fs/list?path=` | 列目录（JSON） |
| GET | `/fs/content?path=` | 文本/图片预览（JSON，图片为 data URL） |
| GET | `/fs/read?path=` | 下载原文件（二进制流） |
| POST | `/fs/write?path=[&overwrite=0]` | 上传/覆盖（原始请求体，上限 512 MiB，临时文件写完后原子改名） |
| POST | `/fs/mkdir` | `{"path":"父目录","name":"文件夹名"}` |
| POST | `/fs/rename` | `{"path":"源路径","name":"新名字"}`，同名拒绝 |
| POST | `/fs/delete` | `{"path":"文件或文件夹"}` |
| POST | `/fs/export` | `{"path":"文件或文件夹"}` → `/sdcard/Download/dsh-out` |
| GET | `/adb/info` | 接口地址、令牌、路径（需浏览器会话或令牌） |
| POST | `/adb/token/rotate` | 重新生成令牌（仅浏览器会话） |
| POST | `/terminal/exec` | 命令行工具（仅浏览器会话） |

鉴权：

- 浏览器页面：已登录的 DSH 会话 Cookie（经 Connection 的 `admit()`，兼容旧版 `requestRejection`）；
- adb / 脚本：`x-dsh-app-tools-token` 请求头（「ADB 接入」页里的令牌）；
- Host/Origin 不可信的 403 不会被令牌绕过；没有 Connection 服务时全部拒绝。

## 令牌与安全

- 令牌首次使用时自动生成，存放在 `$DSH_HOME/app-tools/adb-token.json`
  （权限 600，位于应用私有目录，普通应用读不到），可在「ADB 接入」页重新生成，
  旧令牌立即失效。
- 令牌只用于本插件的文件接口，但这些接口覆盖整个应用私有目录（包括应用配置与凭据），
  **拿到令牌≈能改本应用的文件**，请勿外传，泄露后立即重新生成。
- 命令行和令牌轮换只允许浏览器会话调用，不能用令牌执行命令。
- 导出到共享存储的文件其他应用可读，注意隐私。

## 已知限制

- 命令行没有 TTY（交互式程序不可用），命令最长 120 秒，仅浏览器会话可调用。
- 文件接口只覆盖本应用私有目录，无法读取其他应用的数据。
- 插件主机模块在部分环境无法热替换，改动源码后需重启 DSH 生效。
- 当前主要面向 Android 端 DSH 应用（路径、shell 执行器、私有目录均按该应用适配）。

## 文件结构

```
package.json        DSH bundle / client 声明与导出
cordis.patch.yml    插入 app-tools 插件行
server.js           Host：令牌、文件路由、raw 上传/下载、命令行执行
client.js           Web Client：三个侧栏入口与页面
locale/             插件元数据（中/英）与界面文案
icon.svg            插件图标
README.md           本文件
```
