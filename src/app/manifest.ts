import type { MetadataRoute } from "next";

/** Lets players add the game to the home screen (required for reminders on iPhone). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Dnevni derbi",
    short_name: "Derbi",
    description: "Jedna utakmica dnevno. Osam pitanja.",
    start_url: "/",
    display: "standalone",
    background_color: "#0d1a12",
    theme_color: "#0d1a12",
    lang: "bs",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
