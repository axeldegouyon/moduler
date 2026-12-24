"use client";

import Image, { type ImageProps } from "next/image";
import { useStore } from "../client/store.js";

/** A picture in the size the screen needs. Those of the store itself are read locally. */
export function Picture({ src, alt, ...props }: Omit<ImageProps, "src"> & { src: string }) {
  const { storeUrl } = useStore().config;
  const isOwn = src.startsWith(`${storeUrl}/`);
  return <Image src={isOwn ? src.slice(storeUrl.length) : src} alt={alt} {...props} />;
}
