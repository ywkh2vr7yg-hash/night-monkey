// WebXR entry. The same game runs flat on a phone or a laptop and in a headset
// when one is attached: the renderer stays in charge of the frame loop, and a
// session simply changes where the picture goes.

/// True when this browser and device can open an immersive-vr session.
export async function xrSupported() {
  if (!navigator.xr || typeof navigator.xr.isSessionSupported !== 'function') return false;
  try {
    return await navigator.xr.isSessionSupported('immersive-vr');
  } catch {
    return false;
  }
}

/// Opens a headset session on the running renderer. Resolves to the session, or
/// null when it was refused (no entitlement, user dismissed the prompt, ...) —
/// the game keeps running flat in that case.
export async function enterVR(renderer) {
  if (!navigator.xr) return null;
  try {
    const session = await navigator.xr.requestSession('immersive-vr', {
      optionalFeatures: ['local-floor', 'bounded-floor']
    });
    renderer.xr.setReferenceSpaceType('local-floor');
    await renderer.xr.setSession(session);
    return session;
  } catch {
    return null;
  }
}
