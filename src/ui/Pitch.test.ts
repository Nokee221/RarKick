import { describe, expect, it } from "vitest";
import { ballX, kitColors, layoutPlayers } from "./Pitch";

describe("pitch layout", () => {
  it("puts six players per team on the pitch", () => {
    const players = layoutPlayers(0, null, "red", "blue");
    expect(players.filter((p) => p.color === "red")).toHaveLength(6);
    expect(players.filter((p) => p.color === "blue")).toHaveLength(6);
    for (const p of players) {
      expect(p.x).toBeGreaterThanOrEqual(3);
      expect(p.x).toBeLessThanOrEqual(97);
    }
  });

  it("sends the team in possession to the ball", () => {
    for (const ball of [-2, -1, 0, 1, 2]) {
      for (const side of ["me", "opp"] as const) {
        const players = layoutPlayers(ball, side, "red", "blue");
        const team = players.filter((p) => p.color === (side === "me" ? "red" : "blue"));
        const nearest = Math.min(...team.map((p) => Math.abs(p.x - ballX(ball))));
        expect(nearest).toBeLessThanOrEqual(4);
      }
    }
  });

  it("moves the whole team forward when the ball advances", () => {
    const back = layoutPlayers(-2, null, "red", "blue").filter((p) => p.color === "red");
    const front = layoutPlayers(2, null, "red", "blue").filter((p) => p.color === "red");
    front.slice(1).forEach((p, i) => expect(p.x).toBeGreaterThan(back[i + 1].x));
  });

  it("puts the ball on the goal line at ±3", () => {
    expect(ballX(3)).toBeGreaterThan(95);
    expect(ballX(-3)).toBeLessThan(5);
    expect(ballX(0)).toBe(50);
  });

  it("dresses the opponent in white when both clubs share a colour", () => {
    expect(kitColors(4, 4).opp).toBe("#EDEDED");
    expect(kitColors(4, 0).opp).not.toBe("#EDEDED");
  });
});
