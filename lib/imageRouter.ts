// Image router (MASTER-PROMPT, capability-based since v0.1 — reads the ChatGPT row in Mesh, never the plan name):
//   text-heavy + thinking_images                → ChatGPT, Thinking infographics
//   text-heavy + image_capability more+         → ChatGPT, standard infographics
//   text-heavy + limited / none                 → Gemini, with the ChatGPT limit shown
//   same subject / edit / combine images      → Gemini Nano Banana (Gemini 2.5 Flash Image)
//   quick variant                             → Meta AI
//   else                                      → ask user, default ChatGPT
import { z } from "zod";
import type { ImageCapability, ImageNeed, Subscription } from "./types";

export interface ImageFlags {
  needTextHeavy?: boolean;
  needInfographic?: boolean;
  needWordsInImage?: boolean;
  needSameSubject?: boolean;
  needEdit?: boolean;
  needCombineImages?: boolean;
  needQuickVariant?: boolean;
}

export interface ImageRoute {
  need: ImageNeed;
  provider: "chatgpt" | "gemini" | "meta_ai";
  model: string;
  why: string;
  askUser: boolean;
}

export type ChatGptCaps = Pick<Subscription, "image_capability" | "thinking_images"> & { label?: string };

const STANDARD: ImageCapability[] = ["more", "more_complex", "unlimited"];

/** `caps` = the user's ChatGPT row from Mesh. Omit it when unknown (old behaviour: ChatGPT). */
export function routeImage(f: ImageFlags, caps?: ChatGptCaps | null): ImageRoute {
  if (f.needTextHeavy || f.needInfographic || f.needWordsInImage) {
    const label = caps?.label ? ` (${caps.label})` : "";
    if (caps === undefined) {
      return { need: "text_heavy", provider: "chatgpt", model: "ChatGPT / gpt-image-1", why: "Text-heavy winner: infographics, carousels with words, diagrams.", askUser: false };
    }
    if (caps?.thinking_images) {
      return { need: "text_heavy", provider: "chatgpt", model: "ChatGPT / Thinking images", why: `Your ChatGPT plan${label} has Thinking images: best for complex infographics.`, askUser: false };
    }
    if (caps && STANDARD.includes(caps.image_capability)) {
      return { need: "text_heavy", provider: "chatgpt", model: "ChatGPT / gpt-image-1", why: `Standard infographics on your ChatGPT plan${label}. No Thinking images on this plan.`, askUser: false };
    }
    return {
      need: "text_heavy",
      provider: "gemini",
      model: "Gemini Nano Banana / Gemini 2.5 Flash Image",
      why: caps ? `Your ChatGPT plan${label} has limited images — using Gemini instead.` : "No ChatGPT plan in Mesh — using Gemini. Add one in Mesh to route infographics to ChatGPT.",
      askUser: false,
    };
  }
  if (f.needSameSubject || f.needEdit || f.needCombineImages) {
    return { need: "same_subject", provider: "gemini", model: "Gemini Nano Banana / Gemini 2.5 Flash Image", why: "Consistent subject + edit winner.", askUser: false };
  }
  if (f.needQuickVariant) return { need: "quick_variant", provider: "meta_ai", model: "Meta AI", why: "Fast caption + quick variants.", askUser: false };
  return { need: "unsure", provider: "chatgpt", model: "ChatGPT / gpt-image-1", why: "Not sure — defaulted to ChatGPT. Pick a need to change it.", askUser: true };
}

export function flagsFor(need: ImageNeed): ImageFlags {
  switch (need) {
    case "text_heavy":
      return { needTextHeavy: true };
    case "same_subject":
      return { needSameSubject: true };
    case "quick_variant":
      return { needQuickVariant: true };
    case "unsure":
      return {};
  }
}

/** Guess flags from a plain prompt (user can override). */
export function inferFlags(prompt: string): ImageFlags {
  const p = prompt.toLowerCase();
  return {
    needTextHeavy: /\b(infographic|carousel|diagram|poster|slide|chart|text|headline|words?)\b/.test(p),
    needSameSubject: /\b(same (character|person|product|subject)|consistent|edit|restyle|combine|product in|new scene)\b/.test(p),
    needQuickVariant: /\b(variant|quick|caption)\b/.test(p),
  };
}

export const IMAGE_NEEDS: ReadonlyArray<{ id: ImageNeed; label: string }> = [
  { id: "text_heavy", label: "Words in image (infographic, carousel, diagram)" },
  { id: "same_subject", label: "Same subject / edit / combine images" },
  { id: "quick_variant", label: "Quick variant + caption" },
  { id: "unsure", label: "Not sure" },
];

export const ImageRequestSchema = z.object({
  prompt: z.string().trim().min(1).max(4000),
  need: z.enum(["text_heavy", "same_subject", "quick_variant", "unsure"]),
  output_url: z.string().trim().max(2000).default(""),
  license_note: z.string().trim().max(500).default(""),
  council_session_id: z.string().uuid().nullable().default(null),
});
