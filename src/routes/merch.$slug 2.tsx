import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/merch/$slug')({
  component: RouteComponent,
})

function RouteComponent() {
  return <div>Hello "/merch/$slug"!</div>
}
