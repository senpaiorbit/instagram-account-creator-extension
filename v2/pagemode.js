/* Page mode detection for Instagram signup.
 * Runs before content.js. Exposes window.IGPageMode. */
(() => {
  const URLS = {
    mobileEmail: "https://www.instagram.com/accounts/signup/email/",
    mobilePhone: "https://www.instagram.com/accounts/signup/phone/",
    desktop: "https://www.instagram.com/accounts/signup/email/",
  };

  const detect = () => {
    const width = window.innerWidth || document.documentElement.clientWidth || 0;
    const ua = navigator.userAgent || "";
    const mobileUA = /Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile|Windows Phone/i.test(ua);
    const mobileHost = /^(m|mobile)\./i.test(location.hostname);
    const narrow = width > 0 && width <= 767;
    const mobile = mobileHost || narrow || (mobileUA && width <= 900);
    return {
      mode: mobile ? "mobile" : "desktop",
      mobile,
      desktop: !mobile,
      width,
      height: window.innerHeight || 0,
      mobileUA,
      reason: mobileHost ? "mobile-host" : narrow ? "narrow-window" : mobileUA ? "mobile-ua" : "desktop-window",
    };
  };

  const signupUrl = () => {
    const mode = detect();
    return mode.desktop ? URLS.desktop : URLS.mobileEmail;
  };

  const isSignupUrl = (href = location.href) =>
    /\/accounts\/(signup|emailsignup)(\/|$|\?)/.test(href);

  window.IGPageMode = { detect, signupUrl, isSignupUrl, URLS };
})();
