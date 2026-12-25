import fs from "node:fs"
import { chromium } from "@playwright/test"
const dir = new URL("../public/", import.meta.url).pathname
const mark = fs.readFileSync(dir + "brand/qjudge-mark.svg", "utf8")
const browser = await chromium.launch()
try {
  const p = await browser.newPage()
  await p.setContent(
    "<style>body{margin:0;background:white}svg{display:block}</style>" + mark,
  )

  for (const [size, safe] of [
    [180, false],
    [192, false],
    [512, false],
    [192, true],
    [512, true],
  ]) {
    const file =
      size === 180
        ? "apple-touch-icon.png"
        : "brand/edu" + (safe ? "-maskable" : "") + "-" + size + ".png"
    await p.setViewportSize({ width: size, height: size })
    const result = await p.evaluate(
      ({ size, safe }) => {
        const svg = document.querySelector("svg"),
          box = svg.querySelector("g").getBBox()
        const w = box.width / (safe ? 0.56 : 0.68)
        svg.setAttribute(
          "viewBox",
          [
            box.x + (box.width - w) / 2,
            box.y + (box.height - w) / 2,
            w,
            w,
          ].join(" "),
        )
        return [
          svg.clientWidth,
          box.width / w,
          Math.hypot(box.width, box.height) / w,
        ]
      },
      { size, safe },
    )
    if (result[0] !== size || (safe && result[2] > 0.8))
      throw Error(JSON.stringify(result))
    await p.screenshot({ path: dir + file })
    console.log(file, result)
  }
} finally {
  await browser.close()
}
