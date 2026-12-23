const $ = (s) => document.querySelector(s);
export const roles = { owner: "所有者", editor: "编辑者", viewer: "查看者" };
export async function call(action, data = {}) {
  let res;
  try {
    res = await fetch("/api/" + action, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Journey": "1" },
      body: JSON.stringify(data),
      cache: "no-store",
    });
  } catch {
    throw Error("服务未连接，请检查本机服务。");
  }
  if (!res.ok) {
    const error = Error(
      {
        400: "请检查输入格式。",
        401:
          action === "login"
            ? "邮箱或密码不正确。"
            : "会话已失效，请重新登录。",
        403: "当前账户无权操作，请刷新核对权限。",
        404: "内容已失效或无访问权限。",
        409: "已有其他设备保存变更，请刷新后重试。",
        413: "数据过大，单次最多 2 MB。",
        429: "操作过于频繁，请稍后再试。",
      }[res.status] || "账户服务暂不可用。",
    );
    error.code = res.status;
    throw error;
  }
  return res.json();
}
export function accountPanel({
  session,
  selected,
  dialog,
  form,
  esc,
  importTrip,
}) {
  const user = session?.account;
  const context = { account: user?.id, trip: selected?.id };
  const title = (t) =>
    '<div class="heading"><h3>' +
    t +
    '</h3><button id="dismiss" type="button">关闭</button></div>';
  function panel(t, body, apply) {
    form.innerHTML = title(t) + body + '<p id="feedback" role="status"></p>';
    $("#dismiss").onclick = () => dialog.close();
    form.onsubmit = (e) => {
      e.preventDefault();
      if (apply) guard(() => apply(Object.fromEntries(new FormData(form))));
    };
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  async function guard(fn) {
    const output = $("#feedback");
    try {
      form.inert = true;
      if (output) output.textContent = "处理中…";
      await fn();
      if (output?.isConnected && output.textContent === "处理中…")
        output.textContent = "";
    } catch (e) {
      if (output?.isConnected) output.textContent = e.message;
      else alert(e.message);
    } finally {
      form.inert = false;
    }
  }
  function login(register = false, info = "") {
    panel(
      register ? "注册行笺" : "登录行笺",
      `
<p>${info || "使用本机账户保存旅行并管理成员。访客计划不会自动写入账户。"}</p>
<label>邮箱<input name="email" type="email" autocomplete="username" required maxlength="254"></label>
<label>密码<input name="password" type="password" autocomplete="${register ? "new" : "current"}-password" minlength="12" maxlength="256" placeholder="至少 12 个字符" required></label>
<p>本地开发版 · 邮箱未验证，暂不支持密码找回。请勿使用其他服务的密码。</p>
<div class="tools"><button class="active">${register ? "注册" : "登录"}</button><button type="button" id="swap">${register ? "已有账号，登录" : "创建账户"}</button></div>
<button type="button" id="guest">继续访客体验</button>`,
      async (data) => {
        await call(register ? "register" : "login", data);
        if (register) login(false, "注册请求已处理，请用邮箱和密码登录。");
        else {
          if (window.BroadcastChannel)
            new BroadcastChannel("journey-auth").postMessage("change");
          location.reload();
        }
      },
    );
    $("#swap").onclick = () => login(!register);
    $("#guest").onclick = () => dialog.close();
    dialog.addEventListener(
      "close",
      () => {
        const pw = form.querySelector("[name=password]");
        if (pw) pw.value = "";
      },
      { once: true },
    );
  }
  const roleOptions =
    '<option value="viewer">查看者</option><option value="editor">编辑者</option>';
  const time = (sec) => new Date(sec * 1000).toLocaleString("zh-CN");
  async function showMembers() {
    const { members, pending } = await call("members", context);
    panel(
      "成员与权限",
      `<p>你是唯一所有者。邀请后对方可查看并导出整份计划、清单及账本。编辑者还可修改这些内容。请先当面核对对方账户编号。</p>
<label>对方的账户编号<input name="person" required minlength="24" maxlength="24" autocomplete="off"></label><label>权限<select name="role">${roleOptions}</select></label>
<button class="active">发出站内邀请</button>
<h4>待接受</h4>${pending.map((x) => `<div class="member">${x.recipient} · ${roles[x.role]}<p>邀请编号 ${x.id.slice(-6)} · 到期 ${time(x.expires)}</p><button type="button" data-revoke="${x.id}">撤销</button></div>`).join("") || "<p>暂无邀请</p>"}
<h4>已加入</h4>${members.map((x) => `<div class="member">${x.user} · ${roles[x.role]}<br><button type="button" data-role="${x.user}" data-next="${x.role === "editor" ? "viewer" : "editor"}">改为${x.role === "editor" ? "查看者" : "编辑者"}</button><button type="button" data-remove="${x.user}">移除</button></div>`).join("") || "<p>只有你</p>"}`,
      async (values) => {
        await call("invite", { ...context, ...values });
        await showMembers();
        $("#feedback").textContent =
          "已处理，有效编号的邀请在 48 小时内可接受。不会发送邮件。";
      },
    );
    form.querySelectorAll("[data-revoke],[data-remove],[data-role]").forEach(
      (b) =>
        (b.onclick = () =>
          guard(async () => {
            const d = b.dataset;
            if (!confirm("确认" + b.textContent + "？")) return;
            await call(d.revoke ? "revoke" : d.remove ? "remove" : "role", {
              ...context,
              invite: d.revoke,
              person: d.remove || d.role,
              role: d.next,
            });
            await showMembers();
          })),
    );
  }
  function profile() {
    if (!user) return login();
    panel(
      "我的账户",
      `<b>${esc(user.email)}</b> · 邮箱未验证<p>你的账户编号仅用于接收邀请，请私下交给信任的旅行同伴。</p>
<input aria-label="账户编号" id="myCode" readonly value="${user.id}">
<h4>待接受的旅行邀请</h4>${session.invites.map((i) => `<div class="member">${roles[i.role]} · 截止 ${time(i.expires)}<p>邀请编号 ${i.id.slice(-6)} · 请先向邀请人核对</p><button data-accept="${i.id}">接受</button><button data-decline="${i.id}">拒绝</button></div>`).join("") || "<p>暂无邀请，可刷新查看。</p>"}
<div class="tools"><button id="refreshAccount">刷新</button><button id="localImport">选择本机计划</button><button id="logout">退出登录</button></div>
<p>账户数据保存在本机服务数据库。行程页可导出 JSON，含账本和清单。定位不会写入账户。共享成员可保留已导出的副本。</p>
${selected?.role === "owner" ? '<button id="manage">管理当前旅行成员</button><button id="erase">删除当前旅行</button>' : ""}`,
    );
    $("#myCode").onclick = (e) => e.target.select();
    $("#refreshAccount").onclick = () => location.reload();
    $("#logout").onclick = () =>
      guard(async () => {
        await call("logout");
        new BroadcastChannel("journey-auth").postMessage("change");
        location.reload();
      });
    $("#localImport").onclick = () => {
      const local = ["journeys1", "guest-v4"].flatMap((key) => {
        try {
          return (
            JSON.parse(
              (key === "journeys1" ? localStorage : sessionStorage).getItem(
                key,
              ),
            )?.list || []
          );
        } catch {
          return [];
        }
      });
      panel(
        "选择本机副本",
        "<p>只导入你选择的计划、账本与清单。原文件保持不变。也可关闭后使用「导入」选择 JSON 文件。</p>" +
          local
            .map(
              (x, i) =>
                `<button type="button" class="trip" data-local="${i}">${esc(x.title)}</button>`,
            )
            .join(""),
      );
      form.querySelectorAll("[data-local]").forEach(
        (b) =>
          (b.onclick = () =>
            guard(async () => {
              if (confirm("复制到当前账户的私人旅行？"))
                await importTrip(local[b.dataset.local]);
            })),
      );
    };
    if ($("#manage")) {
      $("#manage").onclick = () => guard(showMembers);
      $("#erase").onclick = () =>
        guard(async () => {
          if (confirm("将为所有成员永久删除当前旅行及账本。确定删除？")) {
            await call("delete", { ...context, version: selected.version });
            location.reload();
          }
        });
    }
    form.querySelectorAll("[data-accept],[data-decline]").forEach(
      (b) =>
        (b.onclick = () =>
          guard(async () => {
            await call(b.dataset.accept ? "accept" : "decline", {
              ...context,
              invite: b.dataset.accept || b.dataset.decline,
            });
            location.reload();
          })),
    );
  }
  $("#identity").textContent = user
    ? "账户" + (session.invites.length ? " · " + session.invites.length : "")
    : "登录";
  $("#identity").onclick = profile;
  if ($("#manageTrip")) $("#manageTrip").onclick = () => guard(showMembers);
}
