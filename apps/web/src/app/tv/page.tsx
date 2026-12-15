import TvClient from "./TvClient";

export const metadata = { title: "Layar TV — PS Corner" };

/**
 * Layar kunci TV. Dipakai 2 cara:
 *  1. Dibuka di browser untuk demo / simulasi.
 *  2. Dimuat di dalam aplikasi Android TV (apps/tv) sebagai overlay WebView.
 *     Aplikasi native menerima event lewat window.PsTv (JS bridge) untuk
 *     menyembunyikan overlay dan pindah ke input HDMI PS5.
 */
export default function TvPage() {
  return <TvClient />;
}
