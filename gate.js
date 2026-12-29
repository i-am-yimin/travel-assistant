const form = document.querySelector("form");
form.onsubmit = async (e) => {
  e.preventDefault();
  const btn = form.querySelector("button"),
    notice = form.querySelector("[role=status]");
  btn.disabled = true;
  notice.textContent = "正在登录…";
  try {
    const r = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Journey": "1" },
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
      signal: AbortSignal.timeout(20000),
    });
    if (r.ok) {
      form.reset();
      if (window.BroadcastChannel)
        new BroadcastChannel("journey-auth").postMessage("change");
      location.replace("/");
      return;
    }
    notice.textContent =
      r.status === 429
        ? "尝试过多，请稍后重试。"
        : r.status === 401
          ? "邮箱或密码不正确。"
          : "暂时无法登录，请稍后重试。";
  } catch {
    notice.textContent = "连接失败，请检查网络。";
  } finally {
    form.elements.password.value = "";
    btn.disabled = false;
  }
};
