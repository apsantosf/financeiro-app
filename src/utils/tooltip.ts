// src/utils/tooltip.ts

import { Platform } from "react-native";

export function webTooltip(texto?: string): Record<string, any> {
  if (Platform.OS !== "web") return {};
  return {
    ref: (node: any) => {
      if (!node || typeof node.setAttribute !== "function") return;
      if (texto) {
        node.setAttribute("title", texto);
      } else if (typeof node.removeAttribute === "function") {
        node.removeAttribute("title");
      }
    },
  };
}
