"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Loading, PageHeader } from "@/components/ui";
import { AskForm, SessionList } from "./Ask";
import { SessionView } from "./SessionView";

function Inner() {
  const id = useSearchParams().get("id");
  return id ? (
    <SessionView id={id} />
  ) : (
    <>
      <PageHeader title="Council" sub="Ask once. Every model answers. You vote. You decide." />
      <AskForm />
      <SessionList />
    </>
  );
}

export default function CouncilPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Inner />
    </Suspense>
  );
}
