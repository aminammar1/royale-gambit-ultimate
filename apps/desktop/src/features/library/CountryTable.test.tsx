// @vitest-environment happy-dom
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "@testing-library/react";
import { CountryTable, countryName, scoreOf } from "./CountryTable";

afterEach(cleanup);

describe("CountryTable", () => {
  it("names the British nations and ISO countries", () => {
    expect(countryName("GB-ENG")).toBe("England");
    expect(countryName("NO")).toBe("Norway");
  });

  it("scores a draw as half", () => {
    expect(scoreOf({ games: 4, wins: 1, draws: 2 })).toBe(50);
  });

  it("ranks the countries as given, eight at first, and counts the unknown", () => {
    const countries = ["NO", "US", "FR", "DE", "IN", "GB-ENG", "ES", "IT", "NL"].map((country, i) => ({
      country,
      games: 10,
      wins: 9 - i,
      draws: 0,
      losses: 1 + i,
    }));
    render(<CountryTable player="Me" countries={countries} unknown={3} />);
    expect(screen.getByText("Wins most against Norway")).toBeTruthy();
    expect(screen.getAllByRole("row")).toHaveLength(1 + 8);
    expect(screen.getByText(/3 games against players whose country is not known:/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "All 9 countries" }));
    expect(screen.getAllByRole("row")).toHaveLength(1 + 9);
  });
});
