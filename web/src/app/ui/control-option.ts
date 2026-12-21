/** An option as a control of the panel shows it. An option of the API is one. */
export interface ControlOption {
  readonly code: string;
  readonly label: string;
  readonly price: number;
  readonly swatchHex?: string | null;
}
