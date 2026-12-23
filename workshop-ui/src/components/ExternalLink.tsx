/** Link in Markdown content. It opens in a new tab, because leaving the page would wipe the chat. */
export default function ExternalLink({ href, title, children }: Readonly<React.ComponentProps<'a'>>) {
  return <a href={href} title={title} target="_blank" rel="noopener noreferrer">{children}</a>;
}
