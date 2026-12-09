import { CircleAlert, CircleCheck, Clock, TriangleAlert, type LucideIcon } from 'lucide-react'
import type { ComponentProps } from 'react'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import type { AiStatusTone } from '../../utils/ai-status-tone'

/** Colour is never the only cue: every tone except neutral carries an icon next to the label. */
const TONE_STYLES: Record<
  AiStatusTone,
  { readonly className: string; readonly Icon: LucideIcon | null }
> = {
  danger: { className: 'bg-error-container text-on-error-container', Icon: CircleAlert },
  warning: { className: 'bg-warning-container text-on-warning-container', Icon: TriangleAlert },
  progress: { className: 'bg-secondary-container text-on-secondary-container', Icon: Clock },
  success: { className: 'bg-primary/10 text-primary', Icon: CircleCheck },
  neutral: { className: 'border-border bg-card text-muted-foreground', Icon: null },
}

interface AiStatusBadgeProps extends Omit<ComponentProps<typeof Badge>, 'variant' | 'asChild'> {
  readonly tone: AiStatusTone
}

/** One badge for every status the assistant shows, so a tone means the same thing in every card. */
export function AiStatusBadge({ tone, children, className, ...props }: AiStatusBadgeProps) {
  const { className: toneClassName, Icon } = TONE_STYLES[tone]
  return (
    <Badge variant="outline" className={cn(toneClassName, className)} {...props}>
      {Icon ? <Icon data-icon="inline-start" aria-hidden="true" /> : null}
      {children}
    </Badge>
  )
}
