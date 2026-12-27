'use client'

/** TanStack Query Provider（核心运行时，生产包零 Devtools）。 */
import { QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import type { ReactNode } from 'react'

import { makeQueryClient } from '@/lib/queries'

export default function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(makeQueryClient)
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}
