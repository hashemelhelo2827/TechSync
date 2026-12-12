import { useOutletContext } from 'react-router'
import RoleArt from '../../components/domain/RoleArt.jsx'

// Stands in for a page that the shell already routes to but that isn't built yet, with the area's illustration.
export default function NotBuilt() {
  const { area, item } = useOutletContext()
  return (
    <section className="grid place-items-center rounded-[20px] border-2 border-dashed border-line px-6 py-14 text-center">
      <RoleArt area={area} className="mb-5 w-37.5 sm:w-45" />
      <h2 className="text-base font-semibold">This page isn't built yet</h2>
      {item?.covers && <p className="mt-1.5 max-w-md text-sm text-muted">It will cover {item.covers}.</p>}
    </section>
  )
}
