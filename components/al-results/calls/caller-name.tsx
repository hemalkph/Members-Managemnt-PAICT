"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

const OTHER = "__other__";

/** Asked once per device. The page has no login, so this is what the calls are saved under. */
export function CallerName({ names, value, onSave }: { names: string[]; value: string; onSave: (name: string) => void }) {
  const [picked, setPicked] = useState(value && !names.includes(value) ? OTHER : value);
  const [typed, setTyped] = useState(names.includes(value) ? "" : value);
  const name = (picked === OTHER ? typed : picked).trim();
  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle className="text-base font-medium">Who is calling?</CardTitle>
        <CardDescription>Your name is saved with each call you make on this device</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-3 sm:flex sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.length >= 2) onSave(name);
          }}
        >
          <div className="space-y-2 sm:w-64">
            <Label htmlFor="caller-name">Your name</Label>
            <NativeSelect id="caller-name" value={picked} onChange={(e) => setPicked(e.target.value)}>
              <NativeSelectOption value="" disabled>
                Pick your name
              </NativeSelectOption>
              {names.map((n) => (
                <NativeSelectOption key={n} value={n}>
                  {n}
                </NativeSelectOption>
              ))}
              <NativeSelectOption value={OTHER}>Another name</NativeSelectOption>
            </NativeSelect>
          </div>
          {picked === OTHER && (
            <div className="space-y-2 sm:w-64">
              <Label htmlFor="caller-typed">Type your name</Label>
              <Input
                id="caller-typed"
                value={typed}
                maxLength={60}
                autoComplete="name"
                className="h-11 text-base"
                onChange={(e) => setTyped(e.target.value)}
              />
            </div>
          )}
          <Button type="submit" className="h-11" disabled={name.length < 2}>
            Start calling
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
