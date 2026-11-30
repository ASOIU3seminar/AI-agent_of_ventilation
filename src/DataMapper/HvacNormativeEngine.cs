using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;
using HvacAutoCalculator.Domain.Models;

namespace HvacAutoCalculator.DataMapper
{
    public class HvacNormativeEngine
    {
        private readonly HttpClient _httpClient;
        private readonly string _llmUrl;

        public HvacNormativeEngine(HttpClient httpClient, string llmUrl = "http://llm-service:11434")
        {
            _httpClient = httpClient;
            _llmUrl = llmUrl;
        }

        public async Task ApplyNormsAsync(Room room)
        {
            string lower = (room.RawName ?? string.Empty).ToLowerInvariant();
            double vol = room.Volume;

            static bool HasWord(string text, string word) =>
                System.Text.RegularExpressions.Regex.IsMatch(text, $@"(^|[^а-яёa-z0-9]){word}([^а-яёa-z0-9]|$)");

            // 0. Предварительный анализ локальной LLM по OCG-слоям чертежа (при доступности Ollama)
            await TryEnrichWithPlanLlmAsync(room);

            // 1. Подземная автостоянка / хранение автомобилей (СП 113.13330 / СП 60.13330)
            if (lower.Contains("автомобил") || lower.Contains("автостоянк") || lower.Contains("машино") || lower.Contains("паркинг"))
            {
                int spaces = room.PlanParkingClusters > 0
                    ? room.PlanParkingClusters
                    : Math.Max(1, (int)Math.Round(room.Area / 28.0));
                double exhaustBySpaces = spaces * 150.0;
                double exhaustMinRate = Math.Round(vol * 2.0, 0);
                double exhaust = Math.Max(exhaustBySpaces, exhaustMinRate);
                double supply = Math.Round(exhaust * 0.8, 0);

                room.NormalizedType = $"Автостоянка ({room.FireCategory})";
                room.NormCode = "СП 113.13330.2016 / СП 60.13330.2020";
                room.NormCitation = $"По машиноместам (150 м³/ч на м/м, min Kвыт=2.0), приток 80% от вытяжки";
                room.CalculationMethod = $"По м/м ({spaces} м/м, min K=2.0)";
                room.RequiredSupplyAir = supply;
                room.RequiredExhaustAir = exhaust;
                room.CalculationFormula = $"Lвыт = max({spaces}×150, 2.0×{vol}) = {exhaust} м³/ч; Lпр = 0.8×{exhaust} = {supply} м³/ч";
                room.SystemTag = "П-Паркинг / В-Паркинг";
                return;
            }

            // 2. Мусорокамера (изолированная вытяжка по СП 54.13330)
            if (lower.Contains("мусорокамер") || lower.Contains("мусоросбор") || lower.Contains("мусорн"))
            {
                room.NormalizedType = "Мусорокамера";
                room.NormCode = "СП 54.13330.2022 / СП 31-108";
                room.NormCitation = "Изолированная вытяжка K=2.0 ч⁻¹ (min 100 м³/ч), приток не подается";
                room.CalculationMethod = "Изолированная вытяжка (K=2.0, min 100)";
                room.RequiredSupplyAir = 0;
                room.RequiredExhaustAir = Math.Max(100, Math.Round(vol * 2.0, 0));
                room.CalculationFormula = $"Lвыт = max(100, 2.0 × {vol}) = {room.RequiredExhaustAir} м³/ч; Lпр = 0";
                room.SystemTag = "В-Мусор";
                return;
            }

            // 3. Комната уборочного инвентаря / ПУИ (вытяжка K=5, но не менее 100 м3/ч)
            if (lower.Contains("уборочн") || HasWord(lower, "пуи") || lower.Contains("уборка"))
            {
                room.NormalizedType = "ПУИ / Уборочный инвентарь";
                room.NormCode = "СП 118.13330.2022 п. 7.2";
                room.NormCitation = "Вытяжка L = 5*V, но не менее 100 м3/ч; приток перетоком";
                room.CalculationMethod = "По кратности K=5.0 (min 100 м³/ч)";
                room.RequiredSupplyAir = 0;
                room.RequiredExhaustAir = Math.Max(100, Math.Round(vol * 5.0, 0));
                room.CalculationFormula = $"Lвыт = max(100, 5.0 × {vol}) = {room.RequiredExhaustAir} м³/ч; Lпр = 0 (переток)";
                room.SystemTag = "В-СУ";
                return;
            }

            // 4. Санузел раздельный / совмещенный / душевая (СП 118.13330.2022 табл. 7.1, СП 44.13330.2011)
            if (lower.Contains("санузел") || lower.Contains("уборн") || lower.Contains("туалет") || lower.Contains("с/у") || lower.Contains("душев"))
            {
                room.NormalizedType = lower.Contains("душ") ? "Душевая" : "Санузел";
                room.NormCode = "СП 118.13330.2022 табл. 7.1 / СП 44.13330.2011";
                room.NormCitation = "50 м³/ч на 1 унитаз, 25 м³/ч на 1 писсуар, 75 м³/ч на 1 душ.сетку (СП 118.13330 / СП 44.13330)";
                room.CalculationMethod = "По сан. приборам (СП 118.13330)";

                if (room.ToiletCount == 0 && room.UrinalCount == 0 && room.ShowerCount == 0 && room.SinkCount == 0)
                {
                    if (room.PlanSanitaryClusters > 0)
                    {
                        if (lower.Contains("душ"))
                        {
                            room.ShowerCount = room.PlanSanitaryClusters;
                        }
                        else if (room.PlanSanitaryClusters <= 2 || lower.Contains("мгн"))
                        {
                            room.ToiletCount = 1;
                            room.SinkCount = room.PlanSanitaryClusters >= 2 ? 1 : 0;
                        }
                        else
                        {
                            int sinks = room.PlanSanitaryClusters >= 5 ? 2 : 1;
                            room.ToiletCount = Math.Max(1, room.PlanSanitaryClusters - sinks);
                            room.SinkCount = sinks;
                        }
                    }
                    else if (lower.Contains("душ"))
                    {
                        room.ShowerCount = Math.Max(1, (int)Math.Round(room.Area / 3.0));
                    }
                    else if (lower.Contains("женск"))
                    {
                        room.ToiletCount = Math.Max(1, (int)Math.Round(room.Area / 3.5));
                    }
                    else if (lower.Contains("мужск"))
                    {
                        room.ToiletCount = Math.Max(1, (int)Math.Round(room.Area / 5.0));
                        room.UrinalCount = Math.Max(1, (int)Math.Round(room.Area / 5.0));
                    }
                    else
                    {
                        room.ToiletCount = Math.Max(1, (int)Math.Floor(room.Area / 6.0));
                    }
                }

                double exhaust = (room.ToiletCount * 50.0) + (room.UrinalCount * 25.0) + (room.ShowerCount * 75.0) + (room.SinkCount * 20.0);
                if (exhaust < 50.0) exhaust = 50.0;

                room.RequiredSupplyAir = 0;
                room.RequiredExhaustAir = exhaust;

                var formulaParts = new List<string>();
                if (room.ToiletCount > 0) formulaParts.Add($"{room.ToiletCount} унит × 50");
                if (room.UrinalCount > 0) formulaParts.Add($"{room.UrinalCount} писс × 25");
                if (room.ShowerCount > 0) formulaParts.Add($"{room.ShowerCount} душ × 75");
                if (room.SinkCount > 0) formulaParts.Add($"{room.SinkCount} умыв × 20");

                room.CalculationFormula = $"Lвыт = {string.Join(" + ", formulaParts)} = {exhaust} м³/ч; Lпр = 0 (переток по СП 118.13330)";
                room.SystemTag = "В-СУ";
                return;
            }

            // 5. Серверная / ЦОД (расчет по теплоизбыткам или подпор при локальном охлаждении)
            if (lower.Contains("серверн") || HasWord(lower, "цод") || lower.Contains("кроссов"))
            {
                double qKw = room.HeatGainKw > 0 ? room.HeatGainKw : Math.Round(room.Area * 0.25, 1);
                double dt = room.DeltaT >= 2 ? room.DeltaT : 8.0;
                room.NormalizedType = $"Серверная / ЦОД ({room.FireCategory})";
                room.NormCode = "СП 60.13330.2020 прил. И";
                if (room.HasLocalCooling)
                {
                    room.RequiredSupplyAir = Math.Max(60, Math.Round(vol * 1.5, 0));
                    room.RequiredExhaustAir = Math.Max(40, Math.Round(vol * 1.0, 0));
                    room.CalculationMethod = "Подпор при местном охлаждении (Kпр=1.5)";
                    room.NormCitation = "Местное охлаждение: подпор Kпр=1.5 / Kвыт=1.0 ч⁻¹ от пыли";
                }
                else
                {
                    double byHeat = Math.Round((3600.0 * qKw) / (1.005 * 1.2 * dt), 0);
                    room.RequiredSupplyAir = Math.Max(Math.Round(vol * 2.0, 0), byHeat);
                    room.RequiredExhaustAir = Math.Round(room.RequiredSupplyAir * 0.9, 0);
                    room.CalculationMethod = $"По теплоизбыткам (Q={qKw} кВт, Δt={dt}°C)";
                    room.NormCitation = $"Ассимиляция тепла Q={qKw} кВт (Δt={dt}°C) с подпором +10%";
                }
                room.CalculationFormula = $"Lпр = {room.RequiredSupplyAir} м³/ч; Lвыт = {room.RequiredExhaustAir} м³/ч";
                room.SystemTag = "П-Тех / В-Тех";
                return;
            }

            // 6. Электрощитовая / ИБП / СС / КУ АСО (точное совпадение без ложных срабатываний на "сс")
            if (lower.Contains("электрощитов") || HasWord(lower, "грщ") || HasWord(lower, "ибп") || HasWord(lower, "асо") || lower.Contains("коммуникаций ит") || HasWord(lower, "сс") || lower.Contains("слаботоч"))
            {
                room.NormalizedType = $"Электрощитовая / СС ({room.FireCategory})";
                room.NormCode = "СП 60.13330.2020 / ПУЭ";
                room.NormCitation = "Ассимиляция теплоизбытков: вытяжка K=1.5 1/ч, приток не требуется (L_пр=0)";
                room.CalculationMethod = "Вытяжка электропомещений (K=1.5)";
                room.RequiredSupplyAir = 0;
                room.RequiredExhaustAir = Math.Max(30, Math.Round(vol * 1.5, 0));
                room.CalculationFormula = $"Lвыт = max(30, 1.5 × {vol}) = {room.RequiredExhaustAir} м³/ч; Lпр = 0";
                room.SystemTag = "В-Тех";
                return;
            }

            // 7. Дизель-генераторная / Топливохранилище (В1)
            if (lower.Contains("дизель") || HasWord(lower, "дэс") || lower.Contains("топлив"))
            {
                room.NormalizedType = $"ДЭС / Топливная ({room.FireCategory})";
                room.NormCode = "СП 60.13330.2020";
                room.NormCitation = "Технологический воздухообмен ДЭС: приток K=5.0 1/ч, вытяжка K=6.0 1/ч";
                room.CalculationMethod = "Технологический воздухообмен (Kпр=5.0, Kвыт=6.0)";
                room.RequiredSupplyAir = Math.Round(vol * 5.0, 0);
                room.RequiredExhaustAir = Math.Round(vol * 6.0, 0);
                room.CalculationFormula = $"Lпр = 5.0 × {vol} = {room.RequiredSupplyAir} м³/ч; Lвыт = 6.0 × {vol} = {room.RequiredExhaustAir} м³/ч";
                room.SystemTag = "П-ДЭС / В-ДЭС";
                return;
            }

            // 8. Венткамера / Холодильный центр / АУГПТ
            if (lower.Contains("венткамер") || lower.Contains("холодильн") || lower.Contains("кондиционир") || lower.Contains("аугпт"))
            {
                room.NormalizedType = $"Венткамера / Тех ({room.FireCategory})";
                room.NormCode = "СП 60.13330.2020 п. 7.10";
                double sk = lower.Contains("приточ") ? 1.5 : (lower.Contains("вытяж") ? 0.5 : 1.0);
                double ek = lower.Contains("приточ") ? 0.5 : (lower.Contains("вытяж") ? 1.5 : 1.0);
                room.NormCitation = $"Кратность воздухообмена венткамеры: Kпр={sk}, Kвыт={ek} 1/ч";
                room.CalculationMethod = $"По кратности (Kпр={sk}, Kвыт={ek})";
                room.RequiredSupplyAir = Math.Round(vol * sk, 0);
                room.RequiredExhaustAir = Math.Round(vol * ek, 0);
                room.CalculationFormula = $"Lпр = {sk} × {vol} = {room.RequiredSupplyAir} м³/ч; Lвыт = {ek} × {vol} = {room.RequiredExhaustAir} м³/ч";
                room.SystemTag = "П-Тех / В-Тех";
                return;
            }

            // 9. ИТП / Насосная станция / Водомерный узел
            if (HasWord(lower, "итп") || lower.Contains("тепловой") || lower.Contains("насосн") || HasWord(lower, "кнс") || lower.Contains("водомер"))
            {
                double kRate = (lower.Contains("пожаротуш") || lower.Contains("водомер")) ? 1.5 : 3.0;
                room.NormalizedType = $"ИТП / Насосная ({room.FireCategory})";
                room.NormCode = "СП 41-101-95 / СП 60.13330.2020";
                room.NormCitation = $"Кратность механической вентиляции: приток K={kRate}, вытяжка K={kRate}";
                room.CalculationMethod = $"По кратности (K={kRate})";
                room.RequiredSupplyAir = Math.Round(vol * kRate, 0);
                room.RequiredExhaustAir = Math.Round(vol * kRate, 0);
                room.CalculationFormula = $"Lпр = {kRate} × {vol} = {room.RequiredSupplyAir} м³/ч; Lвыт = {kRate} × {vol} = {room.RequiredExhaustAir} м³/ч";
                room.SystemTag = "П-Тех / В-Тех";
                return;
            }

            // 10. Тамбур-шлюз / Лифтовой холл с подпором ПД vs обычный тамбур с ВТЗ
            if (lower.Contains("тамбур-шлюз") || lower.Contains("подпор") || lower.Contains("лифтовой холл"))
            {
                room.NormalizedType = "Тамбур-шлюз ПД";
                room.NormCode = "СП 7.13130.2013 п. 7.14";
                room.NormCitation = "Аварийный подпор воздуха при пожаре (v=1.3 м/с через дверь F=2.0 м², ΔP ≥ 20 Па)";
                room.CalculationMethod = "Противодымный подпор ПД";
                room.RequiredSupplyAir = Math.Round(3600 * 2.0 * 1.3, 0);
                room.RequiredExhaustAir = 0;
                room.CalculationFormula = $"L_ПД = 3600 × 2.0 × 1.3 = {room.RequiredSupplyAir} м³/ч (аварийная ПД)";
                room.SystemTag = "ПД-Подпор";
                return;
            }

            // 11. Кухня / Столовая / Буфет
            if (lower.Contains("кухн") || lower.Contains("столов") || lower.Contains("буфет") || lower.Contains("приема пищи"))
            {
                bool hot = lower.Contains("кухн") || lower.Contains("горяч");
                double sk = hot ? 3.0 : 2.0;
                double ek = hot ? 4.0 : 3.0;
                room.NormalizedType = hot ? "Кухня / Горячий цех" : "Столовая / Буфет";
                room.NormCode = "СП 60.13330.2020 / СП 118.13330";
                room.NormCitation = $"Разрежение в зоне пищеблока: Kпр={sk}, Kвыт={ek} ч⁻¹";
                room.CalculationMethod = $"По кратности (Kпр={sk}, Kвыт={ek})";
                room.RequiredSupplyAir = Math.Round(vol * sk, 0);
                room.RequiredExhaustAir = Math.Round(vol * ek, 0);
                room.CalculationFormula = $"Lпр = {sk} × {vol} = {room.RequiredSupplyAir} м³/ч; Lвыт = {ek} × {vol} = {room.RequiredExhaustAir} м³/ч";
                room.SystemTag = "П-Общ / В-Кухня";
                return;
            }

            // 12. Офисные / Рабочие помещения / Переговорные (строго по людям по СП 60.13330 прил. Ж и СанПиН)
            if (lower.Contains("офис") || lower.Contains("кабинет") || lower.Contains("переговор") || lower.Contains("диспетчер") || lower.Contains("охрана") || HasWord(lower, "пост") || lower.Contains("администр"))
            {
                int people = room.PeopleCount > 0
                    ? room.PeopleCount
                    : (room.PlanFurnitureClusters > 0
                        ? room.PlanFurnitureClusters
                        : Math.Max(1, (int)Math.Ceiling(room.Area / 6.0)));
                room.PeopleCount = people;
                if (room.PlanWindowCount > 0) room.HasNaturalVentilation = true;

                double ratePerPerson = room.HasNaturalVentilation ? 40.0 : (lower.Contains("переговор") ? 30.0 : 60.0);
                double byPeople = Math.Round(people * ratePerPerson, 0);
                double minExchange = Math.Round(vol * 1.0, 0);
                double flow = Math.Max(byPeople, minExchange);

                room.NormalizedType = "Офис / Рабочее помещение";
                room.NormCode = "СП 60.13330.2020 прил. Ж / СанПиН 1.2.3685-21";
                room.NormCitation = $"Санитарная норма: {ratePerPerson} м³/ч на чел ({people} чел), контроль min K=1.0 ч⁻¹";
                room.CalculationMethod = minExchange > byPeople
                    ? $"Мин. кратность K=1.0 (по людям {byPeople} < {minExchange})"
                    : $"По числу людей ({people} чел × {ratePerPerson} м³/ч)";
                room.RequiredSupplyAir = flow;
                room.RequiredExhaustAir = flow;
                room.CalculationFormula = $"Lпр = Lвыт = max({people}×{ratePerPerson}, 1.0×{vol}) = {flow} м³/ч";
                room.SystemTag = "П-Общ / В-Общ";
                return;
            }

            // 10. Кладовые / Склады / Помещения хранения
            if (lower.Contains("кладов") || lower.Contains("склад") || lower.Contains("мусор") || lower.Contains("инвентар") || lower.Contains("хранени") || lower.Contains("архив"))
            {
                room.NormalizedType = $"Кладовая / Склад ({room.FireCategory})";
                room.NormCode = "СП 60.13330.2020 / СП 54.13330.2022";
                room.NormCitation = "Кратность для складских зон: вытяжка K=1.5 1/ч, приток K=1.0 1/ч (разряжение)";
                room.CalculationMethod = "По кратности (Kпр=1.0, Kвыт=1.5)";
                room.RequiredSupplyAir = Math.Round(vol * 1.0, 0);
                room.RequiredExhaustAir = Math.Round(vol * 1.5, 0);
                room.CalculationFormula = $"Lпр = 1.0 × {vol} = {room.RequiredSupplyAir} м³/ч; Lвыт = 1.5 × {vol} = {room.RequiredExhaustAir} м³/ч";
                room.SystemTag = "П-Общ / В-Общ";
                return;
            }

            // 11. Коридоры / Холлы / Лестничные клетки / МОП
            if (lower.Contains("коридор") || lower.Contains("моп") || lower.Contains("лестнич") || lower.Contains("вестибюл"))
            {
                room.NormalizedType = "МОП / Коридор";
                room.NormCode = "СП 60.13330.2020";
                room.NormCitation = "Общеобменная вентиляция коридоров: компенсационный приток K=1.0, вытяжка K=0.5";
                room.CalculationMethod = "По кратности (Kпр=1.0, Kвыт=0.5)";
                room.RequiredSupplyAir = Math.Round(vol * 1.0, 0);
                room.RequiredExhaustAir = Math.Round(vol * 0.5, 0);
                room.CalculationFormula = $"Lпр = 1.0 × {vol} = {room.RequiredSupplyAir} м³/ч; Lвыт = 0.5 × {vol} = {room.RequiredExhaustAir} м³/ч";
                room.SystemTag = "П-Общ / В-Общ";
                return;
            }

            // Если по паттернам не найдено — вызываем локальную нейросеть (Ollama)
            bool llmSuccess = await TryClassifyWithLlmAsync(room);
            if (!llmSuccess)
            {
                // Санитарный дефолт по СП 60.13330
                room.NormalizedType = $"Тех. помещение ({room.FireCategory})";
                room.NormCode = "СП 60.13330.2020";
                room.NormCitation = "Базовый санитарный воздухообмен K=1.0 1/ч";
                room.CalculationMethod = "По кратности (K=1.0)";
                room.RequiredSupplyAir = Math.Round(vol * 1.0, 0);
                room.RequiredExhaustAir = Math.Round(vol * 1.0, 0);
                room.CalculationFormula = $"Lпр = 1.0 × {vol} = {room.RequiredSupplyAir} м³/ч; Lвыт = 1.0 × {vol} = {room.RequiredExhaustAir} м³/ч";
                room.SystemTag = "П-Общ / В-Общ";
            }
        }

        private async Task TryEnrichWithPlanLlmAsync(Room room)
        {
            if (room.LlmAnalyzed) return;
            try
            {
                var mapper = new LlmSemanticMapper(_httpClient, _llmUrl);
                var ai = await mapper.AnalyzeRoomWithPlanAsync(room);
                if (ai == null) return;

                room.LlmAnalyzed = true;
                room.LlmModel = Environment.GetEnvironmentVariable("OLLAMA_MODEL") ?? "qwen2.5:7b";
                room.LlmReasoning = ai.Reasoning;
                if (ai.Toilets > 0) room.ToiletCount = ai.Toilets;
                if (ai.Urinals > 0) room.UrinalCount = ai.Urinals;
                if (ai.Showers > 0) room.ShowerCount = ai.Showers;
                if (ai.Sinks > 0) room.SinkCount = ai.Sinks;
                if (ai.PeopleCount > 0) room.PeopleCount = ai.PeopleCount;
                if (ai.OccupancyMode == "natural") room.HasNaturalVentilation = true;
                if (ai.HeatGainKw > 0) room.HeatGainKw = ai.HeatGainKw;
                if (ai.HasLocalCooling) room.HasLocalCooling = true;
            }
            catch
            {
                // Ollama может быть не запущена локально — продолжаем с OCG-слоями и СП 60.13330
            }
        }

        private async Task<bool> TryClassifyWithLlmAsync(Room room)
        {
            try
            {
                var mapper = new LlmSemanticMapper(_httpClient, _llmUrl);
                var ai = await mapper.AnalyzeRoomWithPlanAsync(room);
                if (ai == null || (ai.SupplyK <= 0 && ai.ExhaustK <= 0)) return false;

                room.LlmAnalyzed = true;
                room.LlmModel = Environment.GetEnvironmentVariable("OLLAMA_MODEL") ?? "qwen2.5:7b";
                room.LlmReasoning = ai.Reasoning;
                room.NormalizedType = string.IsNullOrWhiteSpace(ai.NormalizedType) ? "Помещение" : ai.NormalizedType;
                room.NormCode = string.IsNullOrWhiteSpace(ai.NormCode) ? "СП 60.13330.2020" : ai.NormCode;
                room.SystemTag = string.IsNullOrWhiteSpace(ai.SystemTag) ? "П1/В1" : ai.SystemTag;

                room.RequiredSupplyAir = Math.Round(room.Volume * ai.SupplyK, 0);
                room.RequiredExhaustAir = Math.Round(room.Volume * ai.ExhaustK, 0);
                room.CalculationMethod = $"LLM / По кратности (Kпр={ai.SupplyK}, Kвыт={ai.ExhaustK})";
                room.CalculationFormula = $"Lпр = {ai.SupplyK} × {room.Volume} = {room.RequiredSupplyAir} м³/ч; Lвыт = {ai.ExhaustK} × {room.Volume} = {room.RequiredExhaustAir} м³/ч";
                room.NormCitation = string.IsNullOrWhiteSpace(ai.Reasoning)
                    ? $"Классифицировано LLM (Kпр={ai.SupplyK}, Kвыт={ai.ExhaustK})"
                    : ai.Reasoning;
                return true;
            }
            catch
            {
                return false;
            }
        }

        public EstimateSummaryDto CalculateEstimate(IEnumerable<Room> rooms)
        {
            var summary = new EstimateSummaryDto();
            var list = rooms.ToList();
            if (!list.Any()) return summary;

            var sysGroups = list
                .GroupBy(r => r.SystemTag)
                .OrderBy(g => g.Key);

            int pos = 1;

            foreach (var g in sysGroups)
            {
                string sysCode = g.Key.Split('/')[0].Trim();
                double supplySum = g.Sum(r => r.RequiredSupplyAir);
                double exhaustSum = g.Sum(r => r.RequiredExhaustAir);
                double maxAirflow = Math.Max(supplySum, exhaustSum);

                string sysType = sysCode.StartsWith("П") ? "Приточная установка" : "Вытяжная установка";
                if (sysCode.Contains("Паркинг")) sysType = "Приточно-вытяжная система паркинга";
                if (sysCode.Contains("С/У") || sysCode.Contains("СУ")) sysType = "Вытяжная система санузлов";

                string served = string.Join(", ", g.Select(r => r.Number).Take(12));
                if (g.Count() > 12) served += $" и еще {g.Count() - 12} пом.";

                var sysDto = new HvacSystemGroupDto
                {
                    SystemCode = sysCode,
                    SystemType = sysType,
                    ServedRooms = served,
                    BaseAirflow = Math.Round(maxAirflow, 0),
                    SelectedUnitModel = $"ВЕНТ-МАСТЕР-{Math.Round(maxAirflow * 1.10 / 100) * 100}"
                };

                summary.Systems.Add(sysDto);

                double unitCost = sysDto.TotalAirflowWithReserve > 5000
                    ? 180000 + sysDto.TotalAirflowWithReserve * 28.5
                    : 68000 + sysDto.TotalAirflowWithReserve * 14.0;

                summary.Items.Add(new EstimateLineItemDto
                {
                    Position = pos++,
                    Section = "1. Оборудование",
                    Name = $"Установка вентиляционная {sysDto.SystemCode}",
                    Specification = $"{sysDto.SelectedUnitModel}, L={sysDto.TotalAirflowWithReserve} м3/ч",
                    Unit = "компл.",
                    Quantity = 1,
                    UnitPrice = Math.Round(unitCost, 0)
                });
            }

            double totalDuctArea = Math.Max(25.0, summary.Systems.Sum(s => s.GalvanizedSteelArea));
            int ozkCount = Math.Max(2, list.Count(r => r.FireCategory.StartsWith("В")));
            int damperCount = Math.Max(4, list.Count);
            int grilleCount = Math.Max(6, list.Count * 2);

            summary.Items.Add(new EstimateLineItemDto
            {
                Position = pos++,
                Section = "2. Вентиляционная сеть",
                Name = "Воздуховоды из оцинкованной стали класса Н и П (СП 60.13330)",
                Specification = "Толщина стали 0.5 / 0.7 / 0.9 мм, включая фасонные части (отводы, переходы, тройники)",
                Unit = "м²",
                Quantity = Math.Round(totalDuctArea, 1),
                UnitPrice = 2450
            });

            summary.Items.Add(new EstimateLineItemDto
            {
                Position = pos++,
                Section = "2. Вентиляционная сеть",
                Name = "Клапаны противопожарные огнезадерживающие (ОЗК EI60)",
                Specification = "Нормально открытые с электроприводом Belimo 230В и возвратной пружиной",
                Unit = "шт.",
                Quantity = ozkCount,
                UnitPrice = 16800
            });

            summary.Items.Add(new EstimateLineItemDto
            {
                Position = pos++,
                Section = "2. Вентиляционная сеть",
                Name = "Дроссель-клапаны воздушные регулировочные",
                Specification = "Оцинкованная сталь, ручной сектор управления на ответвлениях",
                Unit = "шт.",
                Quantity = damperCount,
                UnitPrice = 1850
            });

            summary.Items.Add(new EstimateLineItemDto
            {
                Position = pos++,
                Section = "3. Воздухораспределители",
                Name = "Решетки приточно-вытяжные и потолочные диффузоры (АМН / ДПУ)",
                Specification = "Алюминиевые двухрядные с камерой статического давления (КСД)",
                Unit = "шт.",
                Quantity = grilleCount,
                UnitPrice = 3400
            });

            summary.EquipmentTotal = summary.Items.Where(i => i.Section.StartsWith("1.")).Sum(i => i.TotalPrice);
            summary.MaterialsTotal = summary.Items.Where(i => i.Section.StartsWith("2.") || i.Section.StartsWith("3.")).Sum(i => i.TotalPrice);
            summary.InstallationTotal = Math.Round((summary.EquipmentTotal + summary.MaterialsTotal) * 0.40, 0);
            summary.CommissioningTotal = Math.Round(summary.InstallationTotal * 0.12, 0);

            summary.Items.Add(new EstimateLineItemDto
            {
                Position = pos++,
                Section = "4. Монтаж и ПНР",
                Name = "Строительно-монтажные работы систем ОВиК (40%)",
                Specification = "Монтаж оборудования, воздуховодов, клапанов ОЗК и обвязка узлов",
                Unit = "компл.",
                Quantity = 1,
                UnitPrice = summary.InstallationTotal
            });

            summary.Items.Add(new EstimateLineItemDto
            {
                Position = pos++,
                Section = "4. Монтаж и ПНР",
                Name = "Пусконаладочные работы и паспортизация систем по ГОСТ (12%)",
                Specification = "Аэродинамические испытания, настройка дросселей и выпуск паспортов вентустановок",
                Unit = "компл.",
                Quantity = 1,
                UnitPrice = summary.CommissioningTotal
            });

            return summary;
        }
    }
}
