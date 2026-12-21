import { useId, useState, type FormEvent } from "react"
import { Pencil } from "lucide-react"
import { Dialog } from "radix-ui"
import { Button } from "@/components/ui/button"
import { savePlaceName } from "@/lib/api"
import type { JourneyEntry, NamedPlace } from "@/lib/archive"

export default function PlaceNameDialog({ entry, onSaved }: { entry: JourneyEntry; onSaved: (place: NamedPlace) => void }) {
  const inputId = useId()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = name.trim()
    if (saving) return
    if (!value) {
      setError("請輸入地點名稱。")
      return
    }
    setSaving(true)
    setError("")
    try {
      const place = await savePlaceName(entry.position, value)
      onSaved(place)
      setOpen(false)
    } catch (error) {
      setError((error as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={(next) => {
      if (saving) return
      if (next) {
        setName(entry.place?.name ?? "")
        setError("")
      }
      setOpen(next)
    }}>
      <Dialog.Trigger asChild>
        <Button type="button" variant="outline" className="outline-action"><Pencil /> 編輯地點</Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="delete-dialog-overlay" />
        <Dialog.Content className="place-dialog">
          <Dialog.Title>編輯地點名稱</Dialog.Title>
          <Dialog.Description>這個名稱會套用到同一地點的其他日期紀錄。</Dialog.Description>
          <form onSubmit={save}>
            <label htmlFor={inputId}>地點名稱</label>
            <input id={inputId} value={name} maxLength={120} required disabled={saving}
              onChange={(event) => { setName(event.target.value); setError("") }} />
            {error && <p role="alert" className="error-text">{error}</p>}
            <div className="delete-dialog-actions">
              <Dialog.Close asChild>
                <Button type="button" variant="outline" disabled={saving}>取消</Button>
              </Dialog.Close>
              <Button type="submit" disabled={saving}>{saving ? "儲存中…" : "儲存名稱"}</Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
