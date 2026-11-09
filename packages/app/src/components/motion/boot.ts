/**
 * Runs in <head> before first paint: tells the CSS that scroll reveals should
 * wait for <Observe> (MotionObserver.tsx). If the page hasn't hydrated within 4 seconds (slow
 * network, a script error), it lets everything play so nothing stays hidden.
 */
export const MOTION_BOOT = `(function(){var d=document.documentElement;d.dataset.motion="ready";setTimeout(function(){if(!window.__overlapMotion)delete d.dataset.motion},4000)})();`;
