export class Raw {
  readonly value: string;
  constructor(value: string) {
    this.value = value;
  }
  toString(): string {
    return this.value;
  }
}

type Value = Raw | string | number | null | undefined | false | Value[];

export const escape = (text: string): string =>
  text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const render = (value: Value): string => {
  if (value === null || value === undefined || value === false) return '';
  if (Array.isArray(value)) return value.map(render).join('');
  return value instanceof Raw ? value.value : escape(String(value));
};

/** Everything interpolated is escaped unless it came from this function. */
export const html = (parts: TemplateStringsArray, ...values: Value[]): Raw =>
  new Raw(parts.reduce((out, part, at) => out + render(values[at - 1]) + part));
