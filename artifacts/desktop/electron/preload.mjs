/** Expose safe desktop metadata to the renderer (optional future use). */
const { contextBridge } = await import("electron");

contextBridge.exposeInMainWorld("smartSiloDesktop", {
  platform: process.platform,
  isDesktop: true,
});
