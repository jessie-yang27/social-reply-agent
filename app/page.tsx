import mockComments from "@/data/mock-comments.json";
import type { MockComment } from "@/lib/types";
import Inbox from "@/components/Inbox";

export default function Home() {
  return <Inbox comments={mockComments as MockComment[]} />;
}
