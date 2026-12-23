"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import "highlight.js/styles/base16/bright.css";
import "@/styles/hero-code-theme.css";

interface HeroCodeProps {
  examples: { filename: string; html: string }[];
  label: string;
}

export function HeroCode({ examples, label }: HeroCodeProps) {
  const [filename, setFilename] = useState(examples[0].filename);
  const active = examples.find((example) => example.filename === filename) ?? examples[0];

  return (
    <div
      className="animate-fade-in hero-code-theme rounded-2xl border border-border/60 bg-background/60 dark:bg-zinc-950/60 backdrop-blur-xl text-foreground shadow-lg dark:shadow-2xl overflow-hidden w-full relative"
      dir="ltr"
    >
      <div className="flex items-center justify-between gap-2 border-b border-border/40 bg-muted/30 py-1.5 pl-4 pr-2 text-xs">
        <span aria-live="polite" className="truncate font-mono font-medium text-foreground/80">
          {active.filename}
        </span>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="group h-7 gap-1.5 rounded-md border border-border/60 px-2 text-xs text-muted-foreground data-[state=open]:bg-accent data-[state=open]:text-accent-foreground"
            >
              {label}
              <ChevronDown className="size-3.5 transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side="bottom"
            align="center"
            sideOffset={8}
            collisionPadding={8}
            aria-label={label}
            className="origin-top rounded-lg shadow-lg duration-150 motion-reduce:animate-none"
          >
            <DropdownMenuRadioGroup value={active.filename} onValueChange={setFilename}>
              {examples.map(({ filename }) => (
                <DropdownMenuRadioItem
                  key={filename}
                  value={filename}
                  className="cursor-pointer rounded-md font-mono text-xs data-[state=checked]:text-primary"
                >
                  {filename}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div key={active.filename} className="p-3.5 overflow-x-auto text-left bg-transparent relative" dir="ltr">
        <pre className="m-0 text-sm md:text-base leading-relaxed font-mono bg-transparent! p-0!">
          <code
            className="hljs language-typescript text-left bg-transparent!"
            dir="ltr"
            dangerouslySetInnerHTML={{ __html: active.html }}
          />
        </pre>
      </div>
    </div>
  );
}
