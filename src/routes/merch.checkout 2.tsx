import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/merch/checkout')({
  component: RouteComponent,
})

function RouteComponent() {
  return <div>Hello "/merch/checkout"!</div>
}
