"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export interface StageArtworkProps {
  src: string;
  alt: string;
  containerClassName?: string;
  imgClassName?: string;
}

export function StageArtwork({
  src,
  alt,
  containerClassName,
  imgClassName,
}: StageArtworkProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [fitAxis, setFitAxis] = useState<"auto" | "width" | "height">("auto");

  const recomputeFit = useCallback(() => {
    const container = containerRef.current;
    const img = imgRef.current;
    if (!container || !img) return;

    const nw = img.naturalWidth;
    const nh = img.naturalHeight;
    const cw = container.clientWidth;
    const ch = container.clientHeight;

    if (nw <= 0 || nh <= 0 || cw <= 0 || ch <= 0) {
      setFitAxis("auto");
      return;
    }

    const imgAspect = nw / nh;
    const boxAspect = cw / ch;
    setFitAxis(imgAspect >= boxAspect ? "width" : "height");
  }, []);

  useEffect(() => {
    setFitAxis("auto");
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      recomputeFit();
    }
  }, [src, recomputeFit]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => {
        recomputeFit();
      });
      observer.observe(container);
    }

    window.addEventListener("resize", recomputeFit);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", recomputeFit);
    };
  }, [recomputeFit]);

  const sizeClass =
    fitAxis === "width"
      ? "w-full h-auto max-h-full"
      : fitAxis === "height"
        ? "h-full w-auto max-w-full"
        : "max-w-full max-h-full w-auto h-auto";

  return (
    <div
      ref={containerRef}
      className={cn(
        "relative flex items-center justify-center overflow-visible",
        containerClassName
      )}
    >
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        onLoad={recomputeFit}
        className={cn("block object-contain", sizeClass, imgClassName)}
      />
    </div>
  );
}
