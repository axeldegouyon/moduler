/** The colours of the emails. Keep text at a contrast of 4.5:1 or more. */
export interface EmailColors {
  background: string;
  surface: string;
  text: string;
  muted: string;
  line: string;
  accent: string;
  onAccent: string;
}

export interface EmailDesignOptions {
  colors?: Partial<EmailColors>;
  /** Fonts of the reader's own device: most mailboxes load no other. */
  font?: string;
  /** Shown instead of the name of the store. Mailboxes show PNG and JPEG, and not SVG. */
  logo?: {
    /** Where it is: an address, or a path of the store such as `/images/logo.png`. */
    src: string;
    /** In pixels. Make the picture twice as large, for sharp screens. */
    width: number;
    height: number;
  };
}

/** The colours of `styles/tokens.css`: mailboxes read no stylesheet, so they are written here again. */
export const COLORS: EmailColors = {
  background: "#f3f5f4",
  surface: "#ffffff",
  text: "#17201d",
  muted: "#52605b",
  line: "#d5dcd9",
  accent: "#1d5a49",
  onAccent: "#ffffff",
};

/** The fonts of the reader's own device. */
export const FONT = "-apple-system,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
