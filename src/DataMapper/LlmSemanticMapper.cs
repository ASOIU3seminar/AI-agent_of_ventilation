using System;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using HvacAutoCalculator.Domain.Models;

namespace HvacAutoCalculator.DataMapper
{
    public class LlmRoomAnalysisResult
    {
        public string NormalizedType { get; set; } = string.Empty;
        public string NormCode { get; set; } = "СП 60.13330.2020";
        public string SystemTag { get; set; } = "П1/В1";
        public int Toilets { get; set; }
        public int Urinals { get; set; }
        public int Showers { get; set; }
        public int Sinks { get; set; }
        public int PeopleCount { get; set; }
        public string OccupancyMode { get; set; } = "permanent";
        public double HeatGainKw { get; set; }
        public bool HasLocalCooling { get; set; }
        public double SupplyK { get; set; }
        public double ExhaustK { get; set; }
        public string Reasoning { get; set; } = string.Empty;
    }

    public class LlmSemanticMapper
    {
        private readonly HttpClient _httpClient;
        private readonly string _llmBaseUrl;
        private readonly string _model;

        public LlmSemanticMapper(HttpClient httpClient, string llmBaseUrl = "http://llm-service:11434", string model = "qwen2.5:7b")
        {
            _httpClient = httpClient;
            _llmBaseUrl = Environment.GetEnvironmentVariable("OLLAMA_URL") ?? llmBaseUrl;
            _model = Environment.GetEnvironmentVariable("OLLAMA_MODEL") ?? model;
        }

        public async Task<string> NormalizeRoomTypeAsync(string rawName)
        {
            var requestPayload = new
            {
                model = _model,
                prompt = $"Сопоставь название помещения '{rawName}' с категорией из СП 60.13330. Верни только название категории.",
                stream = false,
                options = new { temperature = 0.1 }
            };

            var response = await _httpClient.PostAsJsonAsync($"{_llmBaseUrl.TrimEnd('/')}/api/generate", requestPayload);
            response.EnsureSuccessStatusCode();

            var result = await response.Content.ReadFromJsonAsync<LlmResponse>();
            return result?.Response?.Trim() ?? "Неизвестно";
        }

        public async Task<LlmRoomAnalysisResult?> AnalyzeRoomWithPlanAsync(Room room, CancellationToken cancellationToken = default)
        {
            var prompt = new StringBuilder();
            prompt.AppendLine("Ты инженер-проектировщик ОВиК (СП 60.13330.2020, СП 118.13330.2022, СП 113.13330.2016).");
            prompt.AppendLine($"Помещение № {room.Number}: «{room.RawName}», S={room.Area} м², H={room.EffectiveHeight} м, Кат.={room.FireCategory}.");
            prompt.AppendLine($"Данные OCG-слоев чертежа PDF: санприборы={room.PlanSanitaryClusters}, мебель={room.PlanFurnitureClusters}, парковка={room.PlanParkingClusters}, окна={room.PlanWindowCount}, двери={room.PlanDoorCount}, оборудование={room.PlanEquipmentClusters}.");
            if (!string.IsNullOrWhiteSpace(room.PlanNearbyNotes))
                prompt.AppendLine($"Текстовые примечания рядом на плане: {room.PlanNearbyNotes}");
            prompt.AppendLine("Верни строго JSON с полями: normalizedType, normCode, systemTag, toilets, urinals, showers, sinks, peopleCount, occupancyMode (permanent|natural|temporary), heatGainKw, hasLocalCooling, supplyK, exhaustK, reasoning.");

            var payload = new
            {
                model = _model,
                prompt = prompt.ToString(),
                stream = false,
                format = "json",
                options = new { temperature = 0.1 }
            };

            using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            cts.CancelAfter(TimeSpan.FromSeconds(8));

            var content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");
            var response = await _httpClient.PostAsync($"{_llmBaseUrl.TrimEnd('/')}/api/generate", content, cts.Token);
            if (!response.IsSuccessStatusCode) return null;

            var outerJson = await response.Content.ReadAsStringAsync(cts.Token);
            using var doc = JsonDocument.Parse(outerJson);
            if (!doc.RootElement.TryGetProperty("response", out var respProp)) return null;

            string innerText = respProp.GetString() ?? string.Empty;
            if (string.IsNullOrWhiteSpace(innerText)) return null;

            using var innerDoc = JsonDocument.Parse(innerText);
            var root = innerDoc.RootElement;

            return new LlmRoomAnalysisResult
            {
                NormalizedType = GetStr(root, "normalizedType", room.RawName),
                NormCode = GetStr(root, "normCode", "СП 60.13330.2020"),
                SystemTag = GetStr(root, "systemTag", "П1/В1"),
                Toilets = GetInt(root, "toilets"),
                Urinals = GetInt(root, "urinals"),
                Showers = GetInt(root, "showers"),
                Sinks = GetInt(root, "sinks"),
                PeopleCount = GetInt(root, "peopleCount"),
                OccupancyMode = GetStr(root, "occupancyMode", "permanent"),
                HeatGainKw = GetDouble(root, "heatGainKw"),
                HasLocalCooling = root.TryGetProperty("hasLocalCooling", out var hlc) && hlc.ValueKind == JsonValueKind.True,
                SupplyK = GetDouble(root, "supplyK"),
                ExhaustK = GetDouble(root, "exhaustK"),
                Reasoning = GetStr(root, "reasoning", string.Empty)
            };
        }

        private static string GetStr(JsonElement el, string name, string fallback) =>
            el.TryGetProperty(name, out var p) && p.ValueKind == JsonValueKind.String ? (p.GetString() ?? fallback) : fallback;

        private static int GetInt(JsonElement el, string name) =>
            el.TryGetProperty(name, out var p) && p.ValueKind == JsonValueKind.Number && p.TryGetInt32(out int v) ? Math.Max(0, v) : 0;

        private static double GetDouble(JsonElement el, string name) =>
            el.TryGetProperty(name, out var p) && p.ValueKind == JsonValueKind.Number && p.TryGetDouble(out double v) ? Math.Max(0, v) : 0.0;

        private class LlmResponse { public string Response { get; set; } = string.Empty; }
    }
}