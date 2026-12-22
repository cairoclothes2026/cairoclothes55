// Leave the existing controls in place as a fallback on desktop and before hydration.
export function initNav() {
  if (typeof HTMLDialogElement === "undefined" || !HTMLDialogElement.prototype.showModal) return;
  const phone = matchMedia("(max-width: 600px)");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const q = (s, node = document) => node.querySelector(s);
  const el = (tag, cls, value) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (value) e.textContent = value;
    return e;
  };
  const glyphs = {
    menu: "M3 5h18M3 12h18M3 19h18",
    close: "M5 5l14 14M5 19 19 5",
    globe: "M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M2 12h20M12 2c-6 5-6 15 0 20 6-5 6-15 0-20",
    arrow: "m6 9 6 6 6-6",
    compare: "M12 3v17m-5 1h10M3 7l9-2 9 2M5.5 7l-3.5 7h7zM18.5 7L15 14h7zM2 14q3.5 5 7 0m6 0q3.5 5 7 0"
  };
  const icon = name => {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    for (const [k,v] of Object.entries({viewBox:"0 0 24 24", width:"22", height:"22", fill:"none", stroke:"currentColor", "stroke-width":"1.7", "stroke-linecap":"round", "stroke-linejoin":"round", "aria-hidden":"true"})) svg.setAttribute(k,v);
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", glyphs[name]);
    svg.append(path);
    return svg;
  };
  const button = (cls, label, name) => {
    const b = el("button", cls);
    b.type = "button";
    b.setAttribute("aria-label", label);
    if (name) b.append(icon(name));
    else b.textContent = label;
    return b;
  };
  const link = (label, href) => {
    const a = el("a", "", label);
    a.href = href;
    return a;
  };
  function mount(dock, toolbar, home, locale) {
    const ar = locale === "ar", tr = (a,b) => ar ? a : b;
    const base = "/" + locale, root = ar ? "/" : "/en";
    const label = tr("القائمة","Menu");
    // Enhance the server-rendered popover control in place. Keep a generated
    // button only for older pages that do not have a native trigger.
    const nativeTrigger = q(":scope > button.ccu-trigger[popovertarget]", toolbar);
    const trigger = nativeTrigger || button("ccu-trigger", label, "menu");
    const compare = button("ccu-compare",tr("المقارنة","Compare"),"compare");
    compare.append(el("span","",tr("المقارنة","Compare")));
    const dialog = el("dialog","ccu-menu");
    dialog.setAttribute("aria-label",label);
    dialog.dir = ar ? "rtl" : "ltr";
    dialog.lang = locale;
    const header = el("div","ccu-top");
    const logo = link("",root);
    const img = el("img");
    img.alt = "Cairo Clothes";
    img.src = "/cairo-signature-cream.webp";
    img.width = 1695;
    img.height = 288;
    logo.append(img);
    const close = button("ccu-close",tr("إغلاق القائمة","Close menu"),"close");
    close.autofocus = true;
    header.append(logo, close);
    const list = el("nav","ccu-groups");
    list.setAttribute("aria-label",tr("أقسام الموقع","Site navigation"));
    const foot = el("div","ccu-bottom");
    dialog.append(header,list,foot);
    document.body.append(dialog);
    if (!nativeTrigger) {
      trigger.setAttribute("aria-haspopup","dialog");
      trigger.setAttribute("aria-expanded","false");
      toolbar.append(trigger);
    }
    dock.append(compare);
    const accountTarget = () => {
      const cta = q(".cc-site-action, .cc-mobile-auth-link.is-primary",toolbar);
      if (!cta || cta.origin !== location.origin || !/^\/(ar|en)\/(account|store-dashboard|admin|merchant)(\/|$)/.test(cta.pathname)) return null;
      return cta.getAttribute("href");
    };
    const show = target => {
      if (!target) return;
      target.scrollIntoView({behavior:reduce.matches?"instant":"smooth", block:"center"});
      if (target.matches("button,input,summary,a")) target.focus({preventScroll:true});
    };
    let entry = false, afterBack = null, leaving = false, motion = null;
    const side = ar ? 1 : -1;
    // 960 timing samples/second, interpolated by the compositor at the actual screen rate.
    // Reverse from the current position if someone closes during the entrance.
    function travel(out, done) {
      const from = out ? getComputedStyle(dialog).transform : null;
      motion?.cancel();
      motion = null;
      if (reduce.matches || !dialog.animate || !dialog.open) { done?.(); return }
      const width = Math.max(1,dialog.offsetWidth);
      const start = !out ? side : !from || from === "none" ? 0 : new DOMMatrixReadOnly(from).m41 / width;
      const end = out ? side : 0;
      const count = Math.round(960 * (out ? .40625 : .625) * Math.abs(end-start));
      if (count <= 1) { done?.(); return }
      const frames = Array.from({length:count+1}, (_,i) => {
        const t = i/count;
        const u = out ? t*t*(2-t) : 1-(1-t)**3*(1+1.45*t);
        return {transform:"translate3d("+((start+(end-start)*u)*100).toFixed(5)+"%,0,0)"};
      });
      const active = dialog.animate(frames,{duration:count*1000/960,easing:"linear",fill:"both"});
      motion = active;
      active.onfinish = () => {
        if (active!==motion) return;
        motion=null;
        if(out)done?.();
        active.cancel();
      };
    }
    function finish(next) {
      motion?.cancel();
      motion=null;
      if(dialog.open)dialog.close();
      leaving = false;
      dialog.removeAttribute("data-leaving");
      trigger.setAttribute("aria-expanded","false");
      if (entry && history.state?.ccMobileMenu) {
        entry = false;
        afterBack = next;
        history.back();
      } else if (next) next();
    }
    function dismiss(next) {
      if (leaving) return;
      leaving = true;
      dialog.setAttribute("data-leaving","");
      travel(true, () => finish(next));
    }
    const popped = () => {
      entry = false;
      const next = afterBack;
      afterBack = null;
      if (dialog.open && !leaving) dismiss();
      if (next) requestAnimationFrame(next);
    };
    window.addEventListener("popstate", popped);
    dialog.addEventListener("cancel", e => {e.preventDefault(); dismiss()});
    close.onclick = () => dismiss();
    dialog.addEventListener("click", e => {
      if (leaving) { e.preventDefault(); return }
      const a = e.target.closest("a");
      if (!a || e.defaultPrevented || e.metaKey || e.altKey || e.shiftKey || e.ctrlKey) return;
      if (a.protocol === "mailto:") { dismiss(); return }
      if (entry && history.state?.ccMobileMenu) {
        e.preventDefault();
        entry = false;
        dismiss(() => location.replace(a.href));
      } else dismiss();
    });
    const group = (title, ...items) => {
      const details = el("details");
      details.setAttribute("name","ccu-sections");
      const summary = el("summary","",title);
      summary.append(icon("arrow"));
      details.append(summary,...items.filter(Boolean));
      list.append(details);
      return details;
    };
    const task = (title, action) => {
      const b = button("",title);
      b.onclick = () => dismiss(() => runAction(action));
      return b;
    };
    let latest, lastState, lastArrivals;
    function fillArrivals() {
      if (!latest) return;
      const source = q("#catalog-updates");
      const arrivals = Array.from(source?.querySelectorAll("li a") || []).slice(0,3);
      const key = arrivals.map(a=>a.href+" "+a.textContent).join("|") || q("#catalog-updates p")?.textContent || "";
      if (key === lastArrivals) return;
      lastArrivals = key;
      latest.replaceChildren(el("b","",tr("أحدث القطع","Latest arrivals")));
      if (arrivals.length) {
        for (const a of arrivals) latest.append(link(a.textContent, a.getAttribute("href")));
      } else latest.append(el("p","",key || tr("لا توجد قطع حاليًا.","No pieces listed yet.")));
    }
    function buildMenu() {
      list.replaceChildren();
      foot.replaceChildren();
      lastState = accountTarget();
      const storeArea = /^\/(ar|en)\/(admin|merchant|store-dashboard)(\/|$)/;
      const inDashboard = storeArea.test(location.pathname) || storeArea.test(lastState||"");
      lastArrivals = null;
      latest = home ? el("div","ccu-latest") : null;
      const discover = group(tr("اكتشف","Discover"),
        task(tr("البحث عن قطعة","Find a piece"),"search"),
        task(tr("تصفّح الفئات","Browse categories"),"categories"),
        latest || task(tr("أحدث القطع","Latest arrivals"),"arrivals"));
      fillArrivals();
      group(tr("المحلات","Stores"),
        link(tr("دليل المحلات","Store directory"),base+"/stores"),
        link(tr("المتاجر الأونلاين","Online stores"),base+"/online-stores"));
      group(tr("حسابي","My account"),
        link(tr("المفضلة","Favorites"),base+"/favorites"),
        task(tr("مقارنة القطع","Compare pieces"),"compare"),
        lastState && !inDashboard && link(tr("دولابي","My wardrobe"),base+"/account#wardrobe"),
        !inDashboard && link(tr("إعدادات الحساب","Account settings"),base+"/account#account-details"));
      group(tr("لأصحاب المحلات","For store owners"),
        link(tr("تسجيل محل","List your store"),base+"/join-store"),
        link(tr("إدارة المحل","Store dashboard"),base+"/store-dashboard"),
        link(tr("الاشتراكات","Subscriptions"),base+"/subscriptions"));
      group(tr("المساعدة","Help"),
        task(tr("الأسئلة الشائعة","Frequently asked questions"),"help"),
        link(tr("تواصل معنا","Contact us"),"mailto:cairoclothes2026@gmail.com"));
      group(tr("عن الموقع","About"),
        link(tr("من نحن","About Cairo Clothes"),base+"/about"),
        link(tr("الشروط والأحكام","Terms and conditions"),base+"/terms"),
        link(tr("سياسة الخصوصية","Privacy policy"),base+"/privacy"));
      const language = q(".cc-site-lang",toolbar) || q(".cc-header .cc-lang");
      const other = link(ar?"English":"العربية",language?.getAttribute("href") || (ar?"/en":"/"));
      other.lang = other.hreflang = ar?"en":"ar";
      other.className = "ccu-language";
      other.prepend(icon("globe"));
      list.append(other);
      if (lastState) foot.append(link(tr("حسابي","My account"),lastState));
      else foot.append(link(tr("تسجيل الدخول","Sign in"),base+"/login"),link(tr("إنشاء حساب","Create account"),base+"/register"));
      return discover;
    }
    function openMenu(arrivals = false) {
      if (leaving || dialog.open) return;
      const discover = buildMenu();
      if (arrivals) discover.open = true;
      if (!dialog.open) {
        try {
          history.pushState({...history.state,ccMobileMenu:true},"",location.href);
          entry = true;
        } catch { entry = false }
        trigger.setAttribute("aria-expanded","true");
        dialog.showModal();
        travel(false);
      }
      list.scrollTop = 0;
      close.focus({preventScroll:true});
    }
    const activate = event => {
      // If the popover was opened before this module arrived, let a second
      // press dismiss it natively. Only intercept presses handled by the dialog.
      if (trigger.popoverTargetElement?.matches(":popover-open")) return;
      event.preventDefault();
      openMenu();
    };
    trigger.addEventListener("click",activate);
    let hint, timer;
    function comparePieces() {
      const go = q(".cc-compare-go");
      if (go && !go.disabled) {
        if (go.getAttribute("aria-expanded") !== "true") go.click();
        go.focus({preventScroll:true});
        return;
      }
      const first = q('.cc-grid .cc-compare-btn[aria-pressed="false"]:not(:disabled)');
      show(first || q("#discover"));
      hint?.remove();
      clearTimeout(timer);
      hint = el("div","ccu-hint", first
        ? go ? tr("اختر قطعة أخرى لعرض المقارنة.","Select one more piece to compare.")
          : tr("اضغط على «قارن» في قطعتين أو ثلاث.","Select Compare on two or three pieces.")
        : tr("اختر قطعًا من نتائج البحث للمقارنة.","Find pieces to compare in the results."));
      hint.setAttribute("role","status");
      hint.dir = dialog.dir;
      document.body.append(hint);
      timer = setTimeout(() => hint.remove(),4200);
    }
    function runAction(action) {
      if (!home) { location.assign(root+"#"+action); return }
      switch (action) {
        case "compare": comparePieces(); break;
        case "arrivals": openMenu(true); break;
        case "search": show(q("#cc-q-mobile") || q("#discover")); break;
        case "categories": show(q(".cc-mobile-categories button") || q("#discover")); break;
        case "help": show(q(".cc-visit-faq summary") || q("#cc-faq-title")); break;
      }
    }
    compare.onclick = () => runAction("compare");
    let mounted = true, autoTimer;
    const arriving = location.hash.slice(1);
    if (home && ["compare","arrivals","search","categories","help"].includes(arriving)) {
      const deadline = Date.now() + 6500;
      const whenReady = () => {
        if (!mounted || location.hash !== "#"+arriving) return;
        const restoring = arriving === "compare" && !q(".cc-compare-go:not(:disabled)");
        let n = 0;
        try { n = JSON.parse(sessionStorage.getItem("cc-compare-v1")||"[]").length } catch {}
        if (Date.now() < deadline && ((restoring && n > 1) || (arriving==="search" && !q("#cc-q-mobile") && Date.now()<deadline-5600))) {
          autoTimer = setTimeout(whenReady,140); return;
        }
        history.replaceState(history.state,"",location.pathname+location.search);
        runAction(arriving);
      };
      autoTimer = setTimeout(whenReady,170);
    }
    return {
      dock, toolbar, trigger, compare, locale,
      refresh() {
        if (dialog.open) {
          if (accountTarget() !== lastState) buildMenu();
          else fillArrivals();
        }
      },
      dispose() {
        mounted = false;
        clearTimeout(timer);
        clearTimeout(autoTimer);
        afterBack = null;
        window.removeEventListener("popstate",popped);
        if (dialog.open) finish();
        hint?.remove();
        dialog.remove();
        trigger.removeEventListener("click",activate);
        if (nativeTrigger) trigger.removeAttribute("aria-expanded");
        else trigger.remove();
        compare.remove();
      }
    };
  }
  let current;
  function sync() {
    const dock = phone.matches && q(".cc-mobile-tabbar, .persistent-dock");
    const home = dock && dock.matches(".cc-mobile-tabbar");
    const toolbar = dock && q(home?".cc-mobile-toolbar-actions":".persistent-brand .cc-site-tools");
    const locale = (home && dock.closest("[lang]")?.lang) || (location.pathname.startsWith("/en/") ? "en" : "ar");
    if (current) {
      if (current.dock === dock && current.toolbar === toolbar && current.locale === locale && current.compare.isConnected && current.trigger.isConnected) {
        current.refresh();
        return;
      }
      current.dispose();
      current = null;
    }
    if (!dock || !toolbar) return;
    if (home ? !document.documentElement.style.getPropertyValue("--mobile-toolbar-height")
             : !dock.hasAttribute("data-cc-dock-ready")) return;
    current = mount(dock, toolbar, home, locale);
  }
  let scheduled = false;
  function schedule() {
    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(() => {scheduled = false; sync()});
    }
  }
  const watcher = new MutationObserver(schedule);
  watcher.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:["href","lang","data-cc-dock-ready"]});
  watcher.observe(document.documentElement,{attributes:true,attributeFilter:["style"]});
  phone.addEventListener("change",schedule);
  window.addEventListener("pageshow",schedule);
  schedule();
}
