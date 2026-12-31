import { Switch } from "@/components/live/common";
import { LiveHome } from "@/components/live/home";
import { HomeScreen } from "@/components/screens/home";

export default function Home() {
  return <Switch live={<LiveHome />} demo={<HomeScreen />} />;
}
