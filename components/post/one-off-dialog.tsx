"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { TuteQtyList, type PickedTute, type PostTute } from "@/components/post/tute-picker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { addPostOneOffAction } from "@/lib/actions/post";
import type { PostCardSummary } from "@/lib/post/queries";

/** A parcel for someone who is on no uploaded list. It goes as its own special with exactly these books. */
export function OneOffDialog({
  draftId,
  cards,
  tutes,
  onClose,
  onSaved,
}: {
  draftId: string;
  cards: PostCardSummary[];
  tutes: PostTute[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const live = cards.filter((c) => !c.archived);
  const [card, setCard] = useState(live[0]?.id ?? "");
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [phone1, setPhone1] = useState("");
  const [phone2, setPhone2] = useState("");
  const [items, setItems] = useState<PickedTute[]>([]);
  const [pending, startTransition] = useTransition();

  const save = () =>
    startTransition(async () => {
      if (items.length === 0) return void toast.error("Choose at least one book.");
      const res = await addPostOneOffAction({
        draft_id: draftId,
        card_id: card,
        values: { display_name: name, address, city, phone1: phone1.trim() || null, phone2: phone2.trim() || null },
        items,
      });
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      onSaved();
      onClose();
    });

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add a one-off parcel</DialogTitle>
          <DialogDescription>
            For someone who is on no uploaded list. It goes as its own special parcel and is not counted as a student of the
            card.
          </DialogDescription>
        </DialogHeader>

        <form
          id="one-off"
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="one-off-card">Card</Label>
            <NativeSelect id="one-off-card" value={card} onChange={(e) => setCard(e.target.value)} className="w-full">
              {live.map((c) => (
                <NativeSelectOption key={c.id} value={c.id}>
                  {c.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="one-off-name">Name on the label</Label>
            <Input id="one-off-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={150} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="one-off-address">Address</Label>
            <Textarea id="one-off-address" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={500} rows={3} required />
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="one-off-city">Nearest city</Label>
              <Input id="one-off-city" value={city} onChange={(e) => setCity(e.target.value)} maxLength={100} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="one-off-phone1">Mobile</Label>
              <Input id="one-off-phone1" inputMode="tel" value={phone1} onChange={(e) => setPhone1(e.target.value)} placeholder="07XXXXXXXX" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="one-off-phone2">Second mobile</Label>
              <Input id="one-off-phone2" inputMode="tel" value={phone2} onChange={(e) => setPhone2(e.target.value)} placeholder="Optional" />
            </div>
          </div>
          <section className="space-y-2">
            <Label>Books</Label>
            <TuteQtyList items={items} tutes={tutes} onChange={setItems} disabled={pending} empty="Choose the books to send." />
          </section>
        </form>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="one-off" disabled={pending || !card}>
            Add parcel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
