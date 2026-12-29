/**
 * App tools — Web Client half.
 *
 * Adds two entries to the left sidebar directly below the shipped
 * "Linux environment" row:
 *  - "Command line": runs commands in the app's own shell domain (same uid as
 *    the engine) through /api/app-tools/terminal/exec;
 *  - "Private files": browses, previews, renames, deletes, creates folders in
 *    and exports files out of the app's private data directory.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-app-tools',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useEffect, useRef, useState } = React;

    const API = '/api/app-tools';
    const TERMINAL_PANEL = 'app-tools-terminal';
    const FILES_PANEL = 'app-tools-files';
    const ADB_PANEL = 'app-tools-adb';
    const NS = 'app-tools';
    const JSON_HEADERS = { 'content-type': 'application/json', accept: 'application/json' };
    const CWD_KEY = 'dsh.app-tools.terminal.cwd';
    const HISTORY_KEY = 'dsh.app-tools.terminal.history';

    const zh = {
      'back': '返回',
      'terminal.panel': '命令行工具',
      'terminal.title': '命令行工具',
      'terminal.clear': '清空',
      'terminal.empty': '在下方输入命令，回车运行。命令以本应用的身份执行，无需 root。',
      'terminal.placeholder': '输入命令…',
      'terminal.inputLabel': '命令输入',
      'terminal.run': '运行',
      'terminal.running': '运行中…',
      'terminal.cancel': '取消',
      'terminal.cancelled': '已取消。',
      'terminal.waiting': '运行中…',
      'terminal.timedOut': '已超时并终止。',
      'terminal.truncated': '输出过长，只显示末尾部分。',
      'terminal.exit': '退出码 {code}',
      'terminal.log': '命令输出',
      'files.panel': '私有文件',
      'files.title': '本应用私有目录',
      'files.actions': '更多操作',
      'files.up': '上一级',
      'files.refresh': '刷新',
      'files.newFolder': '新建文件夹',
      'files.newFolderPlaceholder': '文件夹名称',
      'files.create': '创建',
      'files.created': '已创建文件夹。',
      'files.rename': '重命名',
      'files.renamed': '已重命名。',
      'files.save': '保存',
      'files.cancel': '取消',
      'files.export': '导出到共享存储',
      'files.exported': '已导出到：{path}',
      'files.confirmExport': '导出会把内容复制到共享存储的 /sdcard/Download/dsh-out，其他应用可以读取。继续？',
      'files.delete': '删除',
      'files.confirmDelete': '确定删除“{name}”？此操作不可撤销。',
      'files.deleted': '已删除。',
      'files.loading': '加载中…',
      'files.loadFailed': '无法读取此目录。',
      'files.backToList': '返回列表',
      'files.truncated': '文件较大，只显示开头部分。',
      'files.binaryOnly': '二进制文件（{size}），无法预览；可导出到共享存储后查看。',
      'files.empty': '这里没有文件。',
      'files.link': '链接',
      'files.quick.root': '应用目录',
      'files.quick.files': 'files',
      'files.quick.home': 'home',
      'files.quick.incoming': 'incoming',
      'adb.panel': 'ADB 接入',
      'adb.title': 'ADB 接入',
      'adb.intro': '用 adb 里的 curl 直接管理本应用私有文件：在 adb shell 中运行下面的命令即可（本机 /system/bin/curl 可用，示例中的本机路径用 /sdcard/Download）；或先在电脑上执行 adb forward tcp:4145 tcp:4145，再把示例里的 /sdcard/Download 换成本机路径。',
      'adb.baseUrl': '接口地址',
      'adb.token': '访问令牌',
      'adb.copyToken': '复制令牌',
      'adb.copy': '复制',
      'adb.copied': '已复制',
      'adb.rotate': '重新生成令牌',
      'adb.confirmRotate': '重新生成后旧令牌立即失效，使用旧令牌的脚本需要更新。继续？',
      'adb.rotated': '已重新生成令牌。',
      'adb.copyFailed': '复制失败，请长按选择文本复制。',
      'adb.retry': '重试',
      'adb.commands': '常用命令',
      'adb.cmd.list': '列出目录',
      'adb.cmd.read': '下载文件',
      'adb.cmd.write': '上传或覆盖文件',
      'adb.cmd.mkdir': '新建文件夹',
      'adb.cmd.rename': '重命名',
      'adb.cmd.delete': '删除',
      'adb.note': '示例里的 FILE 换成目录中的文件名；上传命令会在目标已存在时直接覆盖（加 ?overwrite=0 可改为存在时报错）。令牌只用于本插件的文件接口，但该接口能读写整个应用私有目录（包括应用配置和凭据），拿到令牌等同于能改本应用的文件，请妥善保管，泄露后点“重新生成令牌”。',
      'errors.generic': '操作失败。',
      'errors.network': '无法连接到应用服务，请重试。',
      'errors.unauthorized': '登录状态已失效，请刷新页面后重试。',
      'errors.forbidden': '没有权限访问。',
      'errors.authUnavailable': '当前无法验证请求。',
      'errors.outsideRoot': '只能访问本应用的私有目录。',
      'errors.notFound': '文件或目录不存在。',
      'errors.alreadyExists': '同名文件或目录已存在。',
      'errors.badName': '名称无效。',
      'errors.badPath': '路径无效。',
      'errors.wrongType': '文件类型不匹配。',
      'errors.notADirectory': '这不是文件夹。',
      'errors.notAFile': '这不是文件。',
      'errors.tooLarge': '内容过大。',
      'errors.shellUnavailable': '当前没有可用的命令行执行器。',
      'errors.noSpace': '存储空间不足。',
      'errors.notEmpty': '文件夹不是空的。',
      'errors.badJson': '请求格式错误。',
      'errors.emptyCommand': '命令为空。',
      'errors.method': '不支持的请求方法。',
      'errors.internal': '内部错误。',
    };

    const en = {
      'back': 'Back',
      'terminal.panel': 'Command line',
      'terminal.title': 'Command line',
      'terminal.clear': 'Clear',
      'terminal.empty': 'Type a command below and press Enter. Commands run as this app, with no root needed.',
      'terminal.placeholder': 'Type a command…',
      'terminal.inputLabel': 'Command input',
      'terminal.run': 'Run',
      'terminal.running': 'Running…',
      'terminal.cancel': 'Cancel',
      'terminal.cancelled': 'Cancelled.',
      'terminal.waiting': 'Running…',
      'terminal.timedOut': 'Timed out and terminated.',
      'terminal.truncated': 'The output was long; only the tail is shown.',
      'terminal.exit': 'Exit code {code}',
      'terminal.log': 'Command output',
      'files.panel': 'Private files',
      'files.title': 'This app\u2019s private directory',
      'files.actions': 'More actions',
      'files.up': 'Up',
      'files.refresh': 'Refresh',
      'files.newFolder': 'New folder',
      'files.newFolderPlaceholder': 'Folder name',
      'files.create': 'Create',
      'files.created': 'Folder created.',
      'files.rename': 'Rename',
      'files.renamed': 'Renamed.',
      'files.save': 'Save',
      'files.cancel': 'Cancel',
      'files.export': 'Export to shared storage',
      'files.exported': 'Exported to: {path}',
      'files.confirmExport': 'Export copies the content to /sdcard/Download/dsh-out in shared storage, where other apps can read it. Continue?',
      'files.delete': 'Delete',
      'files.confirmDelete': 'Delete \u201c{name}\u201d? This cannot be undone.',
      'files.deleted': 'Deleted.',
      'files.loading': 'Loading…',
      'files.loadFailed': 'Could not read this folder.',
      'files.backToList': 'Back to list',
      'files.truncated': 'The file is large; only the beginning is shown.',
      'files.binaryOnly': 'Binary file ({size}) cannot be previewed; export it to shared storage to view it.',
      'files.empty': 'No files here.',
      'files.link': 'link',
      'files.quick.root': 'App data',
      'files.quick.files': 'files',
      'files.quick.home': 'home',
      'files.quick.incoming': 'incoming',
      'adb.panel': 'ADB access',
      'adb.title': 'ADB access',
      'adb.intro': 'Manage this app\u2019s private files from adb with curl. Run the commands below inside adb shell (the device\u2019s /system/bin/curl works; the examples use /sdcard/Download for on-device paths); or run adb forward tcp:4145 tcp:4145 on the computer and replace /sdcard/Download with a local path.',
      'adb.baseUrl': 'Endpoint',
      'adb.token': 'Access token',
      'adb.copyToken': 'Copy token',
      'adb.copy': 'Copy',
      'adb.copied': 'Copied',
      'adb.rotate': 'Regenerate token',
      'adb.confirmRotate': 'Regenerating invalidates the old token immediately; scripts using it must be updated. Continue?',
      'adb.rotated': 'Token regenerated.',
      'adb.copyFailed': 'Copy failed; long-press to select and copy the text.',
      'adb.retry': 'Retry',
      'adb.commands': 'Common commands',
      'adb.cmd.list': 'List a folder',
      'adb.cmd.read': 'Download a file',
      'adb.cmd.write': 'Upload or overwrite a file',
      'adb.cmd.mkdir': 'Create a folder',
      'adb.cmd.rename': 'Rename',
      'adb.cmd.delete': 'Delete',
      'adb.note': 'Replace FILE with a name from the listing; upload overwrites an existing file unless you add ?overwrite=0. The token only opens this plugin\u2019s file routes, but those routes can read and write the whole app-private directory (including app configuration and credentials), so treat the token as access to this app\u2019s files and regenerate it if it leaks.',
      'errors.generic': 'The operation failed.',
      'errors.network': 'Could not reach the app service. Try again.',
      'errors.unauthorized': 'The session has expired. Reload the page and try again.',
      'errors.forbidden': 'Access denied.',
      'errors.authUnavailable': 'This request could not be authenticated.',
      'errors.outsideRoot': 'Only this app\u2019s private directory is accessible.',
      'errors.notFound': 'The file or folder does not exist.',
      'errors.alreadyExists': 'A file or folder with that name already exists.',
      'errors.badName': 'Invalid name.',
      'errors.badPath': 'Invalid path.',
      'errors.wrongType': 'Wrong file type.',
      'errors.notADirectory': 'This is not a folder.',
      'errors.notAFile': 'This is not a file.',
      'errors.tooLarge': 'The content is too large.',
      'errors.shellUnavailable': 'No command executor is available right now.',
      'errors.noSpace': 'Not enough storage space.',
      'errors.notEmpty': 'The folder is not empty.',
      'errors.badJson': 'Malformed request.',
      'errors.emptyCommand': 'The command is empty.',
      'errors.method': 'Unsupported request method.',
      'errors.internal': 'Internal error.',
    };

    const ERROR_KEYS = {
      'unauthorized': 'errors.unauthorized',
      'forbidden': 'errors.forbidden',
      'auth-unavailable': 'errors.authUnavailable',
      'outside-root': 'errors.outsideRoot',
      'not-found': 'errors.notFound',
      'already-exists': 'errors.alreadyExists',
      'bad-name': 'errors.badName',
      'bad-path': 'errors.badPath',
      'wrong-type': 'errors.wrongType',
      'not-a-directory': 'errors.notADirectory',
      'not-a-file': 'errors.notAFile',
      'body-too-large': 'errors.tooLarge',
      'shell-unavailable': 'errors.shellUnavailable',
      'no-space': 'errors.noSpace',
      'not-empty': 'errors.notEmpty',
      'bad-json': 'errors.badJson',
      'empty-command': 'errors.emptyCommand',
      'method-not-allowed': 'errors.method',
      'network': 'errors.network',
      'internal': 'errors.internal',
    };

    const CSS = `
.dshat-page{box-sizing:border-box;display:flex;flex-direction:column;flex:1 1 auto;min-height:0;height:100%;padding-top:var(--dsh-mobile-top-inset,0px);overflow:hidden;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary)}
.dshat-page *{box-sizing:border-box}
.dshat-head{flex:none;display:flex;align-items:center;gap:8px;min-height:56px;padding:6px 8px 6px 12px;border-bottom:1px solid var(--dsw-alias-border-l2)}
.dshat-back{flex:none;display:inline-flex;align-items:center;gap:2px;height:44px;padding:0 12px;border:none;border-radius:22px;background:transparent;color:var(--dsw-alias-label-primary);font-family:inherit;font-size:15px;cursor:pointer}
.dshat-back-glyph{font-size:18px;line-height:1}
.dshat-title{margin:0;font-size:17px;font-weight:600;line-height:24px}
.dshat-body{flex:1 1 auto;min-height:0;overflow:auto;padding:12px 16px calc(12px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:10px}
.dshat-body-fill{overflow:hidden}
.dshat-banner{padding:8px 12px;border-radius:8px;font-size:13px;line-height:1.45;overflow-wrap:anywhere;border:1px solid var(--dsw-alias-border-l2)}
.dshat-banner-error{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}
.dshat-btn{flex:none;height:44px;padding:0 16px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-family:inherit;font-size:15px;cursor:pointer}
.dshat-btn:disabled{opacity:.5;cursor:default}
.dshat-btn-primary{border-color:transparent;background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}
.dshat-term-cwd{flex:none;display:flex;align-items:center;gap:8px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.dshat-cwd-text{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:var(--dsh-font-family-code,ui-monospace,monospace)}
.dshat-term-log{flex:1 1 auto;min-height:140px;overflow:auto;display:flex;flex-direction:column;gap:12px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-1);font-family:var(--dsh-font-family-code,ui-monospace,monospace);font-size:var(--dsh-code-font-size,13px);line-height:1.5}
.dshat-term-empty{color:var(--dsw-alias-label-tertiary);font-family:inherit;font-size:13px}
.dshat-term-entry{display:flex;flex-direction:column;gap:4px;min-width:0}
.dshat-term-cmd{display:flex;gap:6px;white-space:pre-wrap;overflow-wrap:anywhere;font-weight:600}
.dshat-term-prompt{flex:none;color:var(--dsw-alias-brand-primary);user-select:none}
.dshat-term-out{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}
.dshat-term-err{color:var(--dsw-alias-state-error-primary)}
.dshat-term-note{font-size:12px;line-height:1.45;color:var(--dsw-alias-label-secondary);font-family:inherit;overflow-wrap:anywhere}
.dshat-term-input{flex:none;display:flex;align-items:center;gap:8px}
.dshat-field{flex:1 1 auto;min-width:0;height:44px;padding:0 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-family:inherit;font-size:16px}
.dshat-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.dshat-chips{display:flex;flex-wrap:wrap;gap:8px}
.dshat-chip{height:36px;padding:0 14px;border:1px solid var(--dsw-alias-border-l2);border-radius:18px;background:transparent;color:var(--dsw-alias-label-secondary);font-family:inherit;font-size:13px;cursor:pointer}
.dshat-path{font-family:var(--dsh-font-family-code,ui-monospace,monospace);font-size:12px;line-height:1.4;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.dshat-list{display:flex;flex-direction:column;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;overflow:hidden;background:var(--dsw-alias-bg-layer-1)}
.dshat-list-empty{padding:18px 12px;font-size:13px;color:var(--dsw-alias-label-tertiary);text-align:center}
.dshat-item{border-bottom:1px solid var(--dsw-alias-border-l2)}
.dshat-item:last-child{border-bottom:none}
.dshat-row{display:flex;align-items:center;gap:4px;min-height:48px;padding:2px 6px 2px 10px}
.dshat-row-main{flex:1 1 auto;min-width:0;display:flex;align-items:center;gap:10px;padding:8px 0;border:none;background:transparent;color:inherit;font-family:inherit;font-size:15px;text-align:left;cursor:pointer}
.dshat-row-icon{flex:none;display:inline-flex;color:var(--dsw-alias-label-secondary)}
.dshat-row-name{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshat-row-meta{flex:none;font-size:12px;color:var(--dsw-alias-label-tertiary)}
.dshat-row-menu-btn{flex:none;width:44px;height:44px;border:none;border-radius:50%;background:transparent;color:var(--dsw-alias-label-secondary);font-size:20px;line-height:1;cursor:pointer}
.dshat-row-actions{display:flex;flex-wrap:wrap;gap:16px;padding:0 12px 10px}
.dshat-linkbtn{min-height:40px;padding:8px 6px;border:none;background:transparent;color:var(--dsw-alias-link);font-family:inherit;font-size:14px;cursor:pointer}
.dshat-linkbtn:disabled{opacity:.5;cursor:default}
.dshat-danger{color:var(--dsw-alias-state-error-primary)}
.dshat-inline-form{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 12px}
.dshat-inline-form .dshat-field{flex:1 1 160px}
.dshat-preview{display:flex;flex-direction:column;gap:10px;min-height:0;flex:1 1 auto}
.dshat-preview-name{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:15px;font-weight:600}
.dshat-preview-body{flex:1 1 auto;min-height:0;overflow:auto}
.dshat-file-text{margin:0;padding:10px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-1);font-family:var(--dsh-font-family-code,ui-monospace,monospace);font-size:var(--dsh-code-font-size,13px);line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}
.dshat-file-image{display:block;max-width:100%;height:auto;border-radius:10px;border:1px solid var(--dsw-alias-border-l2)}
.dshat-adb-intro{margin:0;font-size:13px;line-height:1.55;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.dshat-adb-section{display:flex;flex-direction:column;gap:8px}
.dshat-adb-section-title{margin:4px 0 0;font-size:15px;font-weight:600}
.dshat-adb-token-value{display:block;padding:10px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-1);font-family:var(--dsh-font-family-code,ui-monospace,monospace);font-size:var(--dsh-code-font-size,13px);line-height:1.5;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere;word-break:break-all;user-select:all}
.dshat-adb-url{font-family:var(--dsh-font-family-code,ui-monospace,monospace);font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere;user-select:all}
.dshat-adb-cmd{display:flex;flex-direction:column;gap:6px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}
.dshat-adb-cmd-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.dshat-adb-cmd-title{font-size:14px;font-weight:600}
.dshat-adb-cmd-code{margin:0;font-family:var(--dsh-font-family-code,ui-monospace,monospace);font-size:var(--dsh-code-font-size,12px);line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--dsw-alias-label-primary);user-select:all}
.dshat-back:focus-visible,.dshat-btn:focus-visible,.dshat-chip:focus-visible,.dshat-row-main:focus-visible,.dshat-row-menu-btn:focus-visible,.dshat-linkbtn:focus-visible,.dshat-field:focus-visible{outline:2px solid var(--dsw-alias-link);outline-offset:2px}
@media (hover:hover){
  .dshat-back:hover,.dshat-btn:hover,.dshat-row-menu-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}
  .dshat-chip:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
  .dshat-btn-primary:hover{background:var(--dsw-alias-button-primary-hover)}
}
`;

    function readStored(key, fallback) {
      try {
        const raw = window.localStorage.getItem(key);
        if (raw === null) return fallback;
        return JSON.parse(raw);
      } catch (cause) {
        return fallback;
      }
    }

    function writeStored(key, value) {
      try {
        window.localStorage.setItem(key, JSON.stringify(value));
      } catch (cause) {
        /* Storage unavailable: state simply stays page-local. */
      }
    }

    function errorText(t, error) {
      if (!error) return t('errors.generic');
      const key = ERROR_KEYS[error.code];
      const base = key ? t(key) : (error.message || t('errors.generic'));
      if (error.detail && error.detail !== error.message && error.detail !== error.code) {
        return base + ' (' + error.detail + ')';
      }
      return base;
    }

    function formatSize(bytes) {
      if (typeof bytes !== 'number' || !isFinite(bytes) || bytes < 0) return '';
      if (bytes < 1024) return bytes + ' B';
      if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
      if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
      return (bytes / (1024 * 1024 * 1024)).toFixed(1) + ' GB';
    }

    async function copyText(text) {
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(text);
          return true;
        }
      } catch (cause) {
        /* fall through to the selection fallback */
      }
      let area = null;
      try {
        area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.left = '-2000px';
        area.style.top = '0';
        document.body.appendChild(area);
        area.select();
        return document.execCommand('copy');
      } catch (cause) {
        return false;
      } finally {
        if (area !== null && area.parentNode) area.parentNode.removeChild(area);
      }
    }

    async function requestJson(path, options) {
      const init = {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { accept: 'application/json' },
      };
      if (options) {
        if (options.method) init.method = options.method;
        if (options.headers) init.headers = Object.assign({}, init.headers, options.headers);
        if (options.body !== undefined) init.body = options.body;
        if (options.signal) init.signal = options.signal;
      }
      let response;
      try {
        response = await fetch(path, init);
      } catch (cause) {
        const error = new Error(cause && cause.message ? cause.message : String(cause));
        error.code = 'network';
        error.detail = '';
        throw error;
      }
      let payload = null;
      try {
        payload = await response.json();
      } catch (cause) {
        payload = null;
      }
      if (!response.ok) {
        const code = payload && typeof payload.error === 'string' ? payload.error : 'http-' + response.status;
        const error = new Error(code);
        error.status = response.status;
        error.code = code;
        error.detail = payload && typeof payload.detail === 'string' ? payload.detail : '';
        throw error;
      }
      if (payload === null) {
        const error = new Error('non-json-response');
        error.status = response.status;
        error.code = 'internal';
        error.detail = '';
        throw error;
      }
      return payload;
    }

    function IconFolderSmall() {
      return h('svg', { viewBox: '0 0 20 20', width: 16, height: 16, 'aria-hidden': true },
        h('path', {
          d: 'M2.5 5.5C2.5 4.7 3.2 4 4 4h3.2l1.7 1.8H16c.8 0 1.5.7 1.5 1.5v7.2c0 .8-.7 1.5-1.5 1.5H4c-.8 0-1.5-.7-1.5-1.5z',
          fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinejoin: 'round',
        }));
    }

    function IconFileSmall() {
      return h('svg', { viewBox: '0 0 20 20', width: 16, height: 16, 'aria-hidden': true },
        h('path', { d: 'M5 2.8h6.2L15 6.6v10.6H5z', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinejoin: 'round' }),
        h('path', { d: 'M11 2.8v4h4', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinejoin: 'round' }));
    }

    function TerminalPanelIcon(props) {
      const size = props && typeof props.size === 'number' ? props.size : 18;
      return h('svg', { viewBox: '0 0 36 36', width: size, height: size, 'aria-hidden': true, style: { display: 'block' } },
        h('path', { d: 'M9 11 L15.5 18 L9 25', fill: 'none', stroke: 'currentColor', strokeWidth: 2.6, strokeLinecap: 'round', strokeLinejoin: 'round' }),
        h('path', { d: 'M17.5 25 H27', fill: 'none', stroke: 'currentColor', strokeWidth: 2.6, strokeLinecap: 'round' }));
    }

    function FilesPanelIcon(props) {
      const size = props && typeof props.size === 'number' ? props.size : 18;
      return h('svg', { viewBox: '0 0 36 36', width: size, height: size, 'aria-hidden': true, style: { display: 'block' } },
        h('path', {
          d: 'M5.5 10.5 C5.5 9.4 6.4 8.5 7.5 8.5 H13 L15.6 11.6 H28.5 C29.6 11.6 30.5 12.5 30.5 13.6 V25.5 C30.5 26.6 29.6 27.5 28.5 27.5 H7.5 C6.4 27.5 5.5 26.6 5.5 25.5 Z',
          fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinejoin: 'round',
        }));
    }

    function AdbPanelIcon(props) {
      const size = props && typeof props.size === 'number' ? props.size : 18;
      return h('svg', { viewBox: '0 0 36 36', width: size, height: size, 'aria-hidden': true, style: { display: 'block' } },
        h('circle', { cx: 13, cy: 13, r: 4.5, fill: 'none', stroke: 'currentColor', strokeWidth: 2.4 }),
        h('path', { d: 'M16.5 16.5 L27 27', fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round' }),
        h('path', { d: 'M23.5 23.5 L27 20', fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round' }),
        h('path', { d: 'M26.5 26.5 L30 23', fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round' }));
    }

    function BackButton(props) {
      return h('button', {
        type: 'button',
        className: 'dshat-back',
        'aria-label': props.t('back'),
        onClick: props.onClick,
      },
      h('span', { className: 'dshat-back-glyph', 'aria-hidden': true }, '\u2039'),
      h('span', null, props.t('back')));
    }

    function Page(props) {
      return h('div', { className: 'dshat-page', 'data-plugin': 'app-tools', 'data-app-tools': props.name },
        h('style', null, CSS),
        h('header', { className: 'dshat-head' },
          h(BackButton, { t: props.t, onClick: props.onClose }),
          h('h1', { className: 'dshat-title' }, props.title)),
        props.children);
    }

    function TerminalPage(props) {
      const t = props.t;
      const close = props.close;
      const [entries, setEntries] = useState([]);
      const [cwd, setCwd] = useState(() => {
        const stored = readStored(CWD_KEY, '');
        return typeof stored === 'string' ? stored : '';
      });
      const [input, setInput] = useState('');
      const [running, setRunning] = useState(false);
      const [notice, setNotice] = useState('');
      const [history, setHistory] = useState(() => {
        const stored = readStored(HISTORY_KEY, []);
        return Array.isArray(stored) ? stored.filter((item) => typeof item === 'string') : [];
      });
      const logRef = useRef(null);
      const inputRef = useRef(null);
      const historyIndex = useRef(-1);
      const nextId = useRef(0);
      const alive = useRef(true);
      const controllerRef = useRef(null);

      useEffect(() => {
        alive.current = true;
        requestJson(API + '/status').then((status) => {
          if (alive.current && status && typeof status.home === 'string') {
            setCwd((prev) => (prev !== '' ? prev : status.home));
          }
        }, (error) => {
          if (alive.current) setNotice(errorText(t, error));
        });
        return () => {
          alive.current = false;
          if (controllerRef.current) controllerRef.current.abort();
        };
      }, []);

      useEffect(() => {
        writeStored(CWD_KEY, cwd);
      }, [cwd]);

      useEffect(() => {
        writeStored(HISTORY_KEY, history.slice(-100));
      }, [history]);

      useEffect(() => {
        const el = logRef.current;
        if (el) el.scrollTop = el.scrollHeight;
      }, [entries]);

      function submit() {
        const command = input.trim();
        if (command === '' || running) return;
        const id = ++nextId.current;
        const runCwd = cwd;
        const controller = new AbortController();
        controllerRef.current = controller;
        setInput('');
        setRunning(true);
        setHistory((prev) => prev.concat([command]));
        historyIndex.current = -1;
        setEntries((prev) => prev.concat([{ id: id, command: command, pending: true }]));
        requestJson(API + '/terminal/exec', {
          method: 'POST',
          headers: JSON_HEADERS,
          body: JSON.stringify({ command: command, cwd: runCwd }),
          signal: controller.signal,
        }).then((result) => {
          if (!alive.current) return;
          if (result && typeof result.cwd === 'string' && result.cwd !== '') setCwd(result.cwd);
          setEntries((prev) => prev.map((item) => item.id === id ? Object.assign({}, item, { pending: false, result: result }) : item));
        }, (error) => {
          if (!alive.current) return;
          if (controller.signal.aborted) {
            setEntries((prev) => prev.map((item) => item.id === id ? Object.assign({}, item, { pending: false, cancelled: true }) : item));
          } else {
            setEntries((prev) => prev.map((item) => item.id === id ? Object.assign({}, item, { pending: false, error: errorText(t, error) }) : item));
          }
        }).then(() => {
          if (controllerRef.current === controller) controllerRef.current = null;
          if (!alive.current) return;
          setRunning(false);
          if (inputRef.current) inputRef.current.focus();
        });
      }

      function cancel() {
        if (controllerRef.current) controllerRef.current.abort();
      }

      function onInputKeyDown(event) {
        if (event.key === 'Enter') {
          event.preventDefault();
          submit();
          return;
        }
        if (event.key === 'ArrowUp' && history.length > 0) {
          event.preventDefault();
          const index = historyIndex.current < 0 ? history.length - 1 : Math.max(0, historyIndex.current - 1);
          historyIndex.current = index;
          setInput(history[index] || '');
          return;
        }
        if (event.key === 'ArrowDown' && historyIndex.current >= 0) {
          event.preventDefault();
          const index = historyIndex.current + 1;
          if (index >= history.length) {
            historyIndex.current = -1;
            setInput('');
            return;
          }
          historyIndex.current = index;
          setInput(history[index] || '');
        }
      }

      function renderEntry(item) {
        let body = null;
        if (item.pending) {
          body = h('div', { className: 'dshat-term-note' }, t('terminal.waiting'));
        } else if (item.cancelled) {
          body = h('div', { className: 'dshat-term-note' }, t('terminal.cancelled'));
        } else if (item.error) {
          body = h('pre', { className: 'dshat-term-out dshat-term-err' }, item.error);
        } else if (item.result) {
          const result = item.result;
          const parts = [];
          if (result.stdout) parts.push(h('pre', { key: 'stdout', className: 'dshat-term-out' }, result.stdout));
          if (result.stderr) parts.push(h('pre', { key: 'stderr', className: 'dshat-term-out dshat-term-err' }, result.stderr));
          if (result.timedOut) parts.push(h('div', { key: 'timeout', className: 'dshat-term-note' }, t('terminal.timedOut')));
          if (result.stdoutTruncated || result.stderrTruncated) parts.push(h('div', { key: 'truncated', className: 'dshat-term-note' }, t('terminal.truncated')));
          if (typeof result.exitCode === 'number' && result.exitCode !== 0) {
            parts.push(h('div', { key: 'exit', className: 'dshat-term-note' }, t('terminal.exit').replace('{code}', String(result.exitCode))));
          }
          if (result.signal && (result.exitCode === null || result.exitCode === undefined) && !result.timedOut) {
            parts.push(h('div', { key: 'signal', className: 'dshat-term-note' }, String(result.signal)));
          }
          body = parts.length > 0 ? parts : null;
        }
        return h('div', { key: item.id, className: 'dshat-term-entry' },
          h('div', { className: 'dshat-term-cmd' },
            h('span', { className: 'dshat-term-prompt', 'aria-hidden': true }, '$'),
            h('span', null, item.command)),
          body);
      }

      return h(Page, { t: t, onClose: close, title: t('terminal.title'), name: 'terminal' },
        h('div', { className: 'dshat-body dshat-body-fill' },
          h('div', { className: 'dshat-term-cwd' },
            h('span', { className: 'dshat-cwd-text', title: cwd }, cwd || '/'),
            h('button', {
              type: 'button',
              className: 'dshat-btn',
              disabled: entries.length === 0 || running,
              onClick: () => setEntries([]),
            }, t('terminal.clear'))),
          notice ? h('div', { className: 'dshat-banner dshat-banner-error', role: 'alert' }, notice) : null,
          h('div', { className: 'dshat-term-log', ref: logRef, role: 'log', 'aria-label': t('terminal.log') },
            entries.length === 0
              ? h('div', { className: 'dshat-term-empty' }, t('terminal.empty'))
              : entries.map(renderEntry)),
          h('div', { className: 'dshat-term-input' },
            h('input', {
              ref: inputRef,
              className: 'dshat-field',
              value: input,
              placeholder: t('terminal.placeholder'),
              'aria-label': t('terminal.inputLabel'),
              disabled: running,
              autoCapitalize: 'off',
              autoCorrect: 'off',
              autoComplete: 'off',
              spellCheck: false,
              onChange: (event) => setInput(event.currentTarget.value),
              onKeyDown: onInputKeyDown,
            }),
            running
              ? h('button', {
                type: 'button',
                className: 'dshat-btn dshat-danger',
                onClick: cancel,
              }, t('terminal.cancel'))
              : null,
            h('button', {
              type: 'button',
              className: 'dshat-btn dshat-btn-primary',
              disabled: running || input.trim() === '',
              onClick: submit,
            }, running ? t('terminal.running') : t('terminal.run')))));
    }

    function FilesPage(props) {
      const t = props.t;
      const close = props.close;
      const [listing, setListing] = useState({ status: 'loading', error: '', path: '', parent: null, entries: [] });
      const [quick, setQuick] = useState(null);
      const [toast, setToast] = useState('');
      const [busy, setBusy] = useState(false);
      const [preview, setPreview] = useState(null);
      const [menuPath, setMenuPath] = useState('');
      const [editing, setEditing] = useState(null);
      const [renameValue, setRenameValue] = useState('');
      const [creating, setCreating] = useState(false);
      const [newName, setNewName] = useState('');
      const alive = useRef(true);
      const loadSeq = useRef(0);
      const previewSeq = useRef(0);

      function load(target) {
        const seq = ++loadSeq.current;
        previewSeq.current += 1;
        setPreview(null);
        setCreating(false);
        setNewName('');
        setEditing(null);
        setMenuPath('');
        setListing((prev) => Object.assign({}, prev, { status: 'loading', error: '', entries: [] }));
        requestJson(API + '/fs/list?path=' + encodeURIComponent(target || '')).then((data) => {
          if (!alive.current || seq !== loadSeq.current) return;
          setListing({
            status: 'ready',
            error: '',
            path: data.path,
            parent: data.parent,
            entries: Array.isArray(data.entries) ? data.entries : [],
          });
        }, (error) => {
          if (!alive.current || seq !== loadSeq.current) return;
          setListing((prev) => Object.assign({}, prev, { status: 'error', error: errorText(t, error), entries: [] }));
        });
      }

      useEffect(() => {
        alive.current = true;
        requestJson(API + '/status').then((status) => {
          if (!alive.current) return;
          setQuick(status && status.paths ? status.paths : null);
          load(status && typeof status.root === 'string' ? status.root : '');
        }, (error) => {
          if (!alive.current) return;
          setListing({ status: 'error', error: errorText(t, error), path: '', parent: null, entries: [] });
        });
        return () => {
          alive.current = false;
        };
      }, []);

      useEffect(() => {
        if (toast === '') return undefined;
        const timer = setTimeout(() => {
          if (alive.current) setToast('');
        }, 5000);
        return () => clearTimeout(timer);
      }, [toast]);

      function doAction(promise, onSuccess) {
        if (busy) return;
        setBusy(true);
        setToast('');
        promise.then((result) => {
          if (!alive.current) return;
          if (onSuccess) onSuccess(result);
        }, (error) => {
          if (alive.current) setToast(errorText(t, error));
        }).then(() => {
          if (alive.current) setBusy(false);
        });
      }

      function createFolder() {
        const name = newName.trim();
        if (name === '' || busy) return;
        doAction(requestJson(API + '/fs/mkdir', {
          method: 'POST',
          headers: JSON_HEADERS,
          body: JSON.stringify({ path: listing.path, name: name }),
        }), () => {
          setCreating(false);
          setNewName('');
          setToast(t('files.created'));
          load(listing.path);
        });
      }

      function saveRename() {
        if (editing === null) return;
        const name = renameValue.trim();
        if (name === '' || busy) return;
        doAction(requestJson(API + '/fs/rename', {
          method: 'POST',
          headers: JSON_HEADERS,
          body: JSON.stringify({ path: editing.path, name: name }),
        }), () => {
          setEditing(null);
          setRenameValue('');
          setToast(t('files.renamed'));
          load(listing.path);
        });
      }

      function removeEntry(entry) {
        if (!window.confirm(t('files.confirmDelete').replace('{name}', entry.name))) return;
        setMenuPath('');
        doAction(requestJson(API + '/fs/delete', {
          method: 'POST',
          headers: JSON_HEADERS,
          body: JSON.stringify({ path: entry.path }),
        }), () => {
          setToast(t('files.deleted'));
          load(listing.path);
        });
      }

      function exportEntry(entry) {
        if (!window.confirm(t('files.confirmExport'))) return;
        setMenuPath('');
        doAction(requestJson(API + '/fs/export', {
          method: 'POST',
          headers: JSON_HEADERS,
          body: JSON.stringify({ path: entry.path }),
        }), (result) => {
          const dest = result && typeof result.dest === 'string' ? result.dest : '';
          setToast(t('files.exported').replace('{path}', dest));
        });
      }

      function openPreview(entry) {
        setMenuPath('');
        const seq = ++previewSeq.current;
        setPreview({ loading: true, path: entry.path, name: entry.name, size: entry.size });
        requestJson(API + '/fs/content?path=' + encodeURIComponent(entry.path)).then((result) => {
          if (!alive.current || seq !== previewSeq.current) return;
          setPreview(Object.assign({ loading: false, path: entry.path, name: entry.name }, result));
        }, (error) => {
          if (!alive.current || seq !== previewSeq.current) return;
          setPreview({ loading: false, path: entry.path, name: entry.name, error: errorText(t, error) });
        });
      }

      function closePreview() {
        previewSeq.current += 1;
        setPreview(null);
      }

      function renderEntry(entry) {
        const isDir = entry.kind === 'dir';
        const isOpen = menuPath === entry.path;
        const isEditing = editing !== null && editing.path === entry.path;
        const parts = [];
        parts.push(h('div', { key: 'row', className: 'dshat-row' },
          h('button', {
            type: 'button',
            className: 'dshat-row-main',
            title: entry.path,
            onClick: () => {
              if (isDir) load(entry.path);
              else openPreview(entry);
            },
          },
          h('span', { className: 'dshat-row-icon', 'aria-hidden': true }, isDir ? IconFolderSmall() : IconFileSmall()),
          h('span', { className: 'dshat-row-name' }, entry.name),
          h('span', { className: 'dshat-row-meta' }, isDir ? '' : (entry.link && entry.kind === 'link' ? t('files.link') : formatSize(entry.size)))),
          h('button', {
            type: 'button',
            className: 'dshat-row-menu-btn',
            'aria-label': t('files.actions'),
            'aria-expanded': isOpen,
            onClick: () => setMenuPath(isOpen ? '' : entry.path),
          }, '\u22ef')));
        if (isOpen && !isEditing) {
          parts.push(h('div', { key: 'actions', className: 'dshat-row-actions' },
            h('button', {
              type: 'button',
              className: 'dshat-linkbtn',
              disabled: busy,
              onClick: () => {
                setMenuPath('');
                setEditing({ path: entry.path, name: entry.name });
                setRenameValue(entry.name);
              },
            }, t('files.rename')),
            h('button', {
              type: 'button',
              className: 'dshat-linkbtn',
              disabled: busy,
              onClick: () => exportEntry(entry),
            }, t('files.export')),
            h('button', {
              type: 'button',
              className: 'dshat-linkbtn dshat-danger',
              disabled: busy,
              onClick: () => removeEntry(entry),
            }, t('files.delete'))));
        }
        if (isEditing) {
          parts.push(h('div', { key: 'edit', className: 'dshat-inline-form' },
            h('input', {
              className: 'dshat-field',
              autoFocus: true,
              value: renameValue,
              'aria-label': t('files.rename'),
              onChange: (event) => setRenameValue(event.currentTarget.value),
              onKeyDown: (event) => {
                if (event.key === 'Enter') saveRename();
                if (event.key === 'Escape') {
                  setEditing(null);
                  setRenameValue('');
                }
              },
            }),
            h('button', {
              type: 'button',
              className: 'dshat-btn dshat-btn-primary',
              disabled: busy || renameValue.trim() === '',
              onClick: saveRename,
            }, t('files.save')),
            h('button', {
              type: 'button',
              className: 'dshat-btn',
              onClick: () => {
                setEditing(null);
                setRenameValue('');
              },
            }, t('files.cancel'))));
        }
        return h('div', { key: entry.path, className: 'dshat-item' }, parts);
      }

      function renderPreview() {
        const item = preview;
        const parts = [];
        if (item.loading) {
          parts.push(h('div', { key: 'loading', className: 'dshat-term-note' }, t('files.loading')));
        } else if (item.error) {
          parts.push(h('div', { key: 'error', className: 'dshat-banner dshat-banner-error', role: 'alert' }, item.error));
        } else if (item.kind === 'text') {
          if (item.truncated) parts.push(h('div', { key: 'truncated', className: 'dshat-term-note' }, t('files.truncated')));
          parts.push(h('pre', { key: 'text', className: 'dshat-file-text' }, item.text || ''));
        } else if (item.kind === 'image') {
          parts.push(h('img', { key: 'image', className: 'dshat-file-image', src: item.dataUrl, alt: item.name }));
        } else {
          parts.push(h('div', { key: 'binary', className: 'dshat-term-note' },
            t('files.binaryOnly').replace('{size}', formatSize(item.size) || '?')));
        }
        return h('div', { className: 'dshat-preview' },
          toast !== '' ? h('div', { className: 'dshat-banner', role: 'status' }, toast) : null,
          h('div', { className: 'dshat-toolbar' },
            h('button', { type: 'button', className: 'dshat-btn', onClick: closePreview }, '\u2039 ' + t('files.backToList')),
            h('span', { className: 'dshat-preview-name', title: item.path }, item.name),
            h('span', { className: 'dshat-row-meta' }, formatSize(item.size)),
            h('button', {
              type: 'button',
              className: 'dshat-btn',
              disabled: busy,
              onClick: () => exportEntry(item),
            }, t('files.export'))),
          h('div', { className: 'dshat-preview-body' }, parts));
      }

      const body = [];
      if (preview !== null) {
        body.push(renderPreview());
      } else {
        if (toast !== '') body.push(h('div', { key: 'toast', className: 'dshat-banner', role: 'status' }, toast));
        if (listing.error !== '') body.push(h('div', { key: 'error', className: 'dshat-banner dshat-banner-error', role: 'alert' }, listing.error));
        body.push(h('div', { key: 'toolbar', className: 'dshat-toolbar' },
          h('button', {
            type: 'button',
            className: 'dshat-btn',
            disabled: busy || listing.parent === null,
            onClick: () => { if (listing.parent !== null) load(listing.parent); },
          }, '\u2191 ' + t('files.up')),
          h('button', {
            type: 'button',
            className: 'dshat-btn',
            disabled: busy,
            onClick: () => load(listing.path),
          }, t('files.refresh')),
          h('button', {
            type: 'button',
            className: 'dshat-btn',
            disabled: busy || listing.status !== 'ready',
            onClick: () => {
              setCreating(!creating);
              setNewName('');
              setEditing(null);
              setMenuPath('');
            },
          }, t('files.newFolder'))));
        if (quick) {
          const chips = [];
          const keys = ['root', 'files', 'home', 'incoming'];
          for (const key of keys) {
            const value = quick[key];
            if (typeof value === 'string' && value !== '') {
              chips.push(h('button', {
                key: key,
                type: 'button',
                className: 'dshat-chip',
                title: value,
                onClick: () => load(value),
              }, t('files.quick.' + key)));
            }
          }
          if (chips.length > 0) body.push(h('div', { key: 'chips', className: 'dshat-chips' }, chips));
        }
        body.push(h('div', { key: 'path', className: 'dshat-path', title: listing.path }, listing.path || '\u2026'));
        if (creating) {
          body.push(h('div', { key: 'creating', className: 'dshat-inline-form' },
            h('input', {
              className: 'dshat-field',
              autoFocus: true,
              value: newName,
              placeholder: t('files.newFolderPlaceholder'),
              'aria-label': t('files.newFolderPlaceholder'),
              onChange: (event) => setNewName(event.currentTarget.value),
              onKeyDown: (event) => {
                if (event.key === 'Enter') createFolder();
                if (event.key === 'Escape') {
                  setCreating(false);
                  setNewName('');
                }
              },
            }),
            h('button', {
              type: 'button',
              className: 'dshat-btn dshat-btn-primary',
              disabled: busy || newName.trim() === '',
              onClick: createFolder,
            }, t('files.create')),
            h('button', {
              type: 'button',
              className: 'dshat-btn',
              onClick: () => {
                setCreating(false);
                setNewName('');
              },
            }, t('files.cancel'))));
        }
        let listContent;
        if (listing.status === 'loading') {
          listContent = h('div', { className: 'dshat-list-empty' }, t('files.loading'));
        } else if (listing.status === 'error') {
          listContent = h('div', { className: 'dshat-list-empty' }, t('files.loadFailed'));
        } else if (listing.entries.length === 0) {
          listContent = h('div', { className: 'dshat-list-empty' }, t('files.empty'));
        } else {
          listContent = listing.entries.map(renderEntry);
        }
        body.push(h('div', { key: 'list', className: 'dshat-list' }, listContent));
      }

      return h(Page, { t: t, onClose: close, title: t('files.title'), name: 'files' },
        h('div', { className: 'dshat-body' }, body));
    }

    function AdbPage(props) {
      const t = props.t;
      const close = props.close;
      const [info, setInfo] = useState(null);
      const [error, setError] = useState('');
      const [notice, setNotice] = useState('');
      const [busy, setBusy] = useState(false);
      const [copied, setCopied] = useState('');
      const alive = useRef(true);

      function loadInfo() {
        setError('');
        requestJson(API + '/adb/info').then((payload) => {
          if (alive.current) setInfo(payload);
        }, (cause) => {
          if (alive.current) setError(errorText(t, cause));
        });
      }

      useEffect(() => {
        alive.current = true;
        loadInfo();
        return () => { alive.current = false; };
      }, []);

      useEffect(() => {
        if (copied === '') return undefined;
        const timer = setTimeout(() => { if (alive.current) setCopied(''); }, 2000);
        return () => clearTimeout(timer);
      }, [copied]);

      useEffect(() => {
        if (notice === '') return undefined;
        const timer = setTimeout(() => { if (alive.current) setNotice(''); }, 4000);
        return () => clearTimeout(timer);
      }, [notice]);

      function copy(text, key) {
        copyText(text).then((ok) => {
          if (!alive.current) return;
          setNotice('');
          setCopied(ok ? key : 'failed:' + key);
        });
      }

      function rotate() {
        if (busy) return;
        if (!window.confirm(t('adb.confirmRotate'))) return;
        setBusy(true);
        setError('');
        requestJson(API + '/adb/token/rotate', { method: 'POST', headers: JSON_HEADERS, body: '{}' }).then((payload) => {
          if (!alive.current) return;
          setInfo(payload);
          setNotice(t('adb.rotated'));
        }, (cause) => {
          if (alive.current) setError(errorText(t, cause));
        }).then(() => {
          if (alive.current) setBusy(false);
        });
      }

      if (info === null) {
        return h(Page, { t: t, onClose: close, title: t('adb.title'), name: 'adb' },
          h('div', { className: 'dshat-body' },
            error !== ''
              ? [
                h('div', { key: 'error', className: 'dshat-banner dshat-banner-error', role: 'alert' }, error),
                h('button', { key: 'retry', type: 'button', className: 'dshat-btn', onClick: loadInfo }, t('adb.retry')),
              ]
              : h('div', { className: 'dshat-term-note' }, t('files.loading'))));
      }

      const token = info.token || '';
      const base = info.baseUrl || '';
      const home = info.home || info.root || '';
      const header = info.tokenHeader || 'x-dsh-app-tools-token';
      const tokenFlag = '-H \'' + header + ': ' + token + '\'';
      const jsonFlag = '-H \'content-type: application/json\'';
      const commands = [
        { key: 'list', title: t('adb.cmd.list'), code: 'curl -s ' + tokenFlag + ' \'' + base + '/fs/list?path=' + home + '\'' },
        { key: 'read', title: t('adb.cmd.read'), code: 'curl -s ' + tokenFlag + ' -o /sdcard/Download/downloaded.bin \'' + base + '/fs/read?path=' + home + '/FILE\'' },
        { key: 'write', title: t('adb.cmd.write'), code: 'curl -s -X POST ' + tokenFlag + ' --data-binary @/sdcard/Download/local.file \'' + base + '/fs/write?path=' + home + '/FILE\'' },
        { key: 'mkdir', title: t('adb.cmd.mkdir'), code: 'curl -s -X POST ' + tokenFlag + ' ' + jsonFlag + ' -d \'{"path":"' + home + '","name":"newdir"}\' \'' + base + '/fs/mkdir\'' },
        { key: 'rename', title: t('adb.cmd.rename'), code: 'curl -s -X POST ' + tokenFlag + ' ' + jsonFlag + ' -d \'{"path":"' + home + '/a.txt","name":"b.txt"}\' \'' + base + '/fs/rename\'' },
        { key: 'delete', title: t('adb.cmd.delete'), code: 'curl -s -X POST ' + tokenFlag + ' ' + jsonFlag + ' -d \'{"path":"' + home + '/a.txt"}\' \'' + base + '/fs/delete\'' },
      ];
      const body = [];
      if (notice !== '') body.push(h('div', { key: 'notice', className: 'dshat-banner', role: 'status' }, notice));
      if (error !== '') body.push(h('div', { key: 'error', className: 'dshat-banner dshat-banner-error', role: 'alert' }, error));
      body.push(h('p', { key: 'intro', className: 'dshat-adb-intro' }, t('adb.intro')));
      body.push(h('div', { key: 'base', className: 'dshat-adb-section' },
        h('span', { className: 'dshat-adb-cmd-title' }, t('adb.baseUrl')),
        h('code', { className: 'dshat-adb-url' }, base)));
      body.push(h('div', { key: 'token', className: 'dshat-adb-section' },
        h('span', { className: 'dshat-adb-cmd-title' }, t('adb.token')),
        h('code', { className: 'dshat-adb-token-value' }, token),
        h('div', { className: 'dshat-toolbar' },
          h('button', { type: 'button', className: 'dshat-btn', onClick: () => copy(token, 'token') }, copied === 'token' ? t('adb.copied') : t('adb.copyToken')),
          h('button', { type: 'button', className: 'dshat-btn dshat-danger', disabled: busy, onClick: rotate }, t('adb.rotate')))));
      if (copied.indexOf('failed:') === 0) {
        body.push(h('div', { key: 'copyfail', className: 'dshat-banner dshat-banner-error', role: 'alert' }, t('adb.copyFailed')));
      }
      body.push(h('h2', { key: 'cmds', className: 'dshat-adb-section-title' }, t('adb.commands')));
      for (const command of commands) {
        body.push(h('div', { key: command.key, className: 'dshat-adb-cmd' },
          h('div', { className: 'dshat-adb-cmd-head' },
            h('span', { className: 'dshat-adb-cmd-title' }, command.title),
            h('button', { type: 'button', className: 'dshat-linkbtn', onClick: () => copy(command.code, command.key) }, copied === command.key ? t('adb.copied') : t('adb.copy'))),
          h('pre', { className: 'dshat-adb-cmd-code' }, command.code)));
      }
      body.push(h('p', { key: 'note', className: 'dshat-adb-intro' }, t('adb.note')));
      return h(Page, { t: t, onClose: close, title: t('adb.title'), name: 'adb' },
        h('div', { className: 'dshat-body' }, body));
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh: zh, en: en }), 'app-tools: dictionaries');
      const t = ctx.locale.bind(NS);

      const close = () => {
        const result = typeof window.__dshNavigationBack === 'function' ? window.__dshNavigationBack('control') : undefined;
        if (result === undefined || result === 'root') ctx.layout.selectPanel(null);
      };

      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: TERMINAL_PANEL,
        order: 31,
        locale: NS,
        label: () => t('terminal.panel'),
      }, TerminalPanelIcon));
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: FILES_PANEL,
        order: 32,
        locale: NS,
        label: () => t('files.panel'),
      }, FilesPanelIcon));
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: ADB_PANEL,
        order: 33,
        locale: NS,
        label: () => t('adb.panel'),
      }, AdbPanelIcon));
      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: TERMINAL_PANEL,
        locale: NS,
        inject: () => ({ close: close }),
      }, TerminalPage));
      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: FILES_PANEL,
        locale: NS,
        inject: () => ({ close: close }),
      }, FilesPage));
      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: ADB_PANEL,
        locale: NS,
        inject: () => ({ close: close }),
      }, AdbPage));
    }

    return {
      inject: ['slots', 'locale', 'layout'],
      apply: apply,
    };
  },
});
