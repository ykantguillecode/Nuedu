import { Annotation, StateEffect } from "@codemirror/state";
/** Cambió el tema o el idioma: hay que rehacer las decoraciones. */
export const repaint = StateEffect.define<null>();
export const external = Annotation.define<boolean>();