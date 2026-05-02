"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

interface PhotoGalleryProps {
  images: string[];
  startIndex?: number;
  onClose: () => void;
}

export function PhotoGallery({ images, startIndex = 0, onClose }: PhotoGalleryProps) {
  const [current, setCurrent] = useState(startIndex);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowLeft") setCurrent((value) => (value - 1 + images.length) % images.length);
      if (event.key === "ArrowRight") setCurrent((value) => (value + 1) % images.length);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [images.length, onClose]);

  if (!images.length) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[90] flex flex-col bg-black/92 text-white"
      onClick={onClose}
    >
      <div className="flex items-center justify-between p-4">
        <span className="text-sm font-medium">
          {current + 1} / {images.length}
        </span>
        <button className="rounded-full p-2 transition hover:bg-white/10" onClick={onClose}>
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center px-16" onClick={(event) => event.stopPropagation()}>
        <button
          className="absolute left-5 z-10 rounded-full bg-white/10 p-3 transition hover:bg-white/20"
          onClick={() => setCurrent((value) => (value - 1 + images.length) % images.length)}
        >
          <ChevronLeft className="h-7 w-7" />
        </button>
        <AnimatePresence mode="wait">
          <motion.img
            key={images[current]}
            src={images[current]}
            alt={`Фото ${current + 1}`}
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.2 }}
            className="max-h-full max-w-full rounded-2xl object-contain shadow-2xl"
          />
        </AnimatePresence>
        <button
          className="absolute right-5 z-10 rounded-full bg-white/10 p-3 transition hover:bg-white/20"
          onClick={() => setCurrent((value) => (value + 1) % images.length)}
        >
          <ChevronRight className="h-7 w-7" />
        </button>
      </div>

      <div className="flex justify-center gap-2 overflow-x-auto p-4" onClick={(event) => event.stopPropagation()}>
        {images.map((image, index) => (
          <button
            key={image}
            onClick={() => setCurrent(index)}
            className={`h-14 w-20 shrink-0 overflow-hidden rounded-lg border-2 transition ${
              index === current ? "border-white opacity-100" : "border-transparent opacity-50 hover:opacity-80"
            }`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image} alt={`Миниатюра ${index + 1}`} className="h-full w-full object-cover" />
          </button>
        ))}
      </div>
    </motion.div>
  );
}
