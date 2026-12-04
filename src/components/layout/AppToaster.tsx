'use client'

import { Toaster } from '@/components/ui/sonner'
import { useAiAssistantPanelStore } from '@/stores/ai-assistant-panel.store'

/**
 * App-wide toaster. While the AI assistant panel is open it sits at the bottom right, where toasts would cover the
 * chat input and stay while hovered, so toasts move to the top centre until the panel closes.
 */
export function AppToaster() {
  const isAiPanelOpen = useAiAssistantPanelStore((state) => state.isOpen)
  return <Toaster richColors position={isAiPanelOpen ? 'top-center' : 'bottom-right'} />
}
