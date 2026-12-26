/** Só o que o app usa do Rocket. O arquivo é copiado do repositório do Datastar e não traz tipos. */
type Codec<T> = { default(value: T): Codec<T> }
type Fragment = { readonly brand: unique symbol }
type Template = (strings: TemplateStringsArray, ...values: unknown[]) => Fragment
export function rocket<Props extends object>(
  tag: `${string}-${string}`,
  definition: {
    /** `light` desenha na própria página, onde as classes do Tailwind valem. */
    mode: 'light'
    props: (codecs: { json: Codec<unknown>; string: Codec<string>; number: Codec<number> }) => {
      [Name in keyof Props]: Codec<Props[Name]> | Codec<unknown>
    }
    /** Com `children`, a tela que se atualiza muda os atributos e não mexe no que o componente desenhou. */
    ignoredByMorph?: boolean | 'children'
    render: (context: { props: Props; svg: Template }) => Fragment
  },
): void
