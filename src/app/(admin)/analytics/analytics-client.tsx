"use client"

import { useEffect, useRef } from "react"
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
} from "chart.js"
import { Bar } from "react-chartjs-2"
import { formatCurrency } from "@/lib/utils"

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend)

type Props = {
  monthlyRevenue: { label: string; total: number }[]
  topTypes: { label: string; count: number }[]
  avgDays: number
  totalClosed: number
  totalTickets: number
  heatmapPoints: { lat: number; lng: number }[]
  mapsApiKey: string
  businessAddress: string
}

export function AnalyticsClient({
  monthlyRevenue,
  topTypes,
  avgDays,
  totalClosed,
  totalTickets,
  heatmapPoints,
  mapsApiKey,
  businessAddress,
}: Props) {
  const totalRevenue = monthlyRevenue.reduce((s, m) => s + m.total, 0)

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold text-white">Analytics</h1>

      {/* Stat cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Total Revenue" value={formatCurrency(totalRevenue)} />
        <StatCard label="Tickets Closed" value={String(totalClosed)} />
        <StatCard label="Avg Turnaround" value={`${avgDays} days`} />
        <StatCard label="Total Tickets" value={String(totalTickets)} />
      </div>

      {/* Revenue chart */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
        <h2 className="text-sm font-semibold text-zinc-300 mb-4">Monthly Revenue (12 months)</h2>
        <div style={{ height: 220 }}>
          <Bar
            data={{
              labels: monthlyRevenue.map((m) => m.label),
              datasets: [
                {
                  label: "Revenue",
                  data: monthlyRevenue.map((m) => m.total),
                  backgroundColor: "rgba(124, 58, 237, 0.7)",
                  borderColor: "rgba(124, 58, 237, 1)",
                  borderWidth: 1,
                  borderRadius: 4,
                },
              ],
            }}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              plugins: {
                legend: { display: false },
                tooltip: {
                  callbacks: {
                    label: (ctx) => formatCurrency(ctx.parsed.y ?? 0),
                  },
                },
              },
              scales: {
                x: { grid: { color: "#27272a" }, ticks: { color: "#71717a", font: { size: 10 } } },
                y: {
                  grid: { color: "#27272a" },
                  ticks: {
                    color: "#71717a",
                    font: { size: 10 },
                    callback: (v) => "$" + Number(v).toFixed(0),
                  },
                  beginAtZero: true,
                },
              },
            }}
          />
        </div>
      </div>

      {/* Top repair types */}
      {topTypes.length > 0 && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-zinc-300 mb-4">Top Repair Types</h2>
          <div className="space-y-2">
            {topTypes.map(({ label, count }, i) => (
              <div key={i} className="flex items-center gap-3">
                <span className="text-xs text-zinc-400 w-48 truncate capitalize">{label}</span>
                <div className="flex-1 bg-zinc-800 rounded-full h-2">
                  <div
                    className="bg-violet-500 h-2 rounded-full"
                    style={{ width: `${(count / topTypes[0].count) * 100}%` }}
                  />
                </div>
                <span className="text-xs text-zinc-400 w-6 text-right">{count}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Customer heatmap */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
        <h2 className="text-sm font-semibold text-zinc-300 mb-4">Customer Heatmap</h2>
        {mapsApiKey ? (
          <HeatmapWidget
            points={heatmapPoints}
            mapsApiKey={mapsApiKey}
            businessAddress={businessAddress}
          />
        ) : (
          <div className="py-8 text-center text-zinc-500 text-sm">
            Configure a Google Maps API key in{" "}
            <a href="/settings" className="text-violet-400 hover:text-violet-300">Settings</a>{" "}
            to enable the customer heatmap.
          </div>
        )}
      </div>
    </div>
  )
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
      <p className="text-xs text-zinc-500 mb-1">{label}</p>
      <p className="text-2xl font-bold text-white">{value}</p>
    </div>
  )
}

function HeatmapWidget({
  points,
  mapsApiKey,
  businessAddress,
}: {
  points: { lat: number; lng: number }[]
  mapsApiKey: string
  businessAddress: string
}) {
  const mapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!mapRef.current) return

    const scriptId = "gmaps-script"
    if (!document.getElementById(scriptId)) {
      const script = document.createElement("script")
      script.id = scriptId
      script.src = `https://maps.googleapis.com/maps/api/js?key=${mapsApiKey}&libraries=visualization&callback=__initMoonlightMap`
      script.async = true
      document.head.appendChild(script)
    }

    ;(window as unknown as Record<string, unknown>).__initMoonlightMap = function () {
      initMap()
    }

    if (typeof (window as unknown as Record<string, unknown>).google !== "undefined") {
      initMap()
    }

    function initMap() {
      const g = (window as unknown as Record<string, unknown>).google as {
        maps: {
          Map: new (el: HTMLElement, opts: object) => {
            setCenter: (c: object) => void
          }
          LatLng: new (lat: number, lng: number) => object
          visualization: {
            HeatmapLayer: new (opts: object) => { setMap: (m: object) => void }
          }
          Geocoder: new () => { geocode: (req: object, cb: (results: Array<{ geometry: { location: { lat: () => number; lng: () => number } } }>, status: string) => void) => void }
        }
      }

      const defaultCenter = { lat: 39.5, lng: -98.35 } // US center
      const map = new g.maps.Map(mapRef.current!, {
        center: defaultCenter,
        zoom: 10,
        mapTypeId: "roadmap",
        styles: [
          { elementType: "geometry", stylers: [{ color: "#212121" }] },
          { elementType: "labels.text.fill", stylers: [{ color: "#757575" }] },
          { elementType: "labels.text.stroke", stylers: [{ color: "#212121" }] },
          { featureType: "road", elementType: "geometry", stylers: [{ color: "#373737" }] },
          { featureType: "water", elementType: "geometry", stylers: [{ color: "#000000" }] },
        ],
      })

      const heatmapData = points.map((p) => new g.maps.LatLng(p.lat, p.lng))

      if (heatmapData.length > 0) {
        const heatmap = new g.maps.visualization.HeatmapLayer({
          data: heatmapData,
          map,
          radius: 30,
        })
        heatmap.setMap(map)
      }

      if (businessAddress) {
        const geocoder = new g.maps.Geocoder()
        geocoder.geocode({ address: businessAddress }, (results, status) => {
          if (status === "OK" && results[0]) {
            const loc = results[0].geometry.location
            ;(map as unknown as { setCenter: (c: object) => void }).setCenter({ lat: loc.lat(), lng: loc.lng() })
          }
        })
      }
    }
  }, [mapsApiKey, businessAddress, points])

  if (points.length === 0) {
    return (
      <div className="py-8 text-center text-zinc-500 text-sm">
        No geocoded customers yet. Add addresses to customers to see them here.
      </div>
    )
  }

  return <div ref={mapRef} style={{ width: "100%", height: 400, borderRadius: 8 }} />
}
