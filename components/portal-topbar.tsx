"use client"

// Page header: title, short subtitle and the page's own buttons.
// (Search lives on the pages that have something to search, e.g. Manage Shifts and Workers.)
export function PortalTopbar({
  title,
  subtitle,
  action,
}: {
  title: string
  subtitle?: string
  action?: React.ReactNode
}) {
  return (
    <header className="sticky top-0 z-10 flex flex-wrap items-center gap-4 border-b border-border bg-background/80 px-5 py-4 backdrop-blur md:px-8">
      <div className="min-w-0 flex-1">
        <h1 className="font-display text-xl font-bold text-foreground md:text-2xl">{title}</h1>
        {subtitle && <p className="mt-0.5 truncate text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {action}
    </header>
  )
}
