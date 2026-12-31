import { getPublicCategories } from "@/lib/content/catalog-server";
import { getPartners } from "@/lib/content/partners-catalog";
import { getEffectiveSectionFields, getPublishedPage } from "@/lib/content/page-content";
import { getPublishedTestimonials } from "@/lib/content/testimonials-catalog";
import { FoodSafetyAgencyMarquee } from "@/components/marketing/FoodSafetyAgencyMarquee";
import { HomeLogisticsImageBand } from "@/components/marketing/HomeLogisticsImageBand";
import { PartnersHomeTeaser } from "@/components/marketing/PartnerSections";
import type { Metadata } from "next";
import { cmsPageMetadata } from "@/lib/content/cms-page-metadata";
import { TraderRoleNotice } from "@/components/marketing/TraderRoleNotice";
import {
  HomeHero,
  ConnectionSection,
  CommoditiesWeTrade,
  SourcedResponsibly,
  ProcessTimeline,
  ShippingTerms,
  PackagingSection,
  ReadyCtaBanner,
  InsightsAndNotes,
} from "@/components/marketing/HomeSections";

export async function generateMetadata(): Promise<Metadata> {
  return cmsPageMetadata("home", {
    title: "Finekarts — Bulk agricultural commodities",
    description:
      "Finekarts is a bulk agricultural commodity distributor and trader — coordinating inspection, diligence, and carriage where contracts require them to safeguard buyer interests.",
  });
}

export default async function HomePage() {
  const [categories, cms, testimonials] = await Promise.all([
    getPublicCategories(),
    getPublishedPage("home"),
    getPublishedTestimonials(),
  ]);
  const connection = getEffectiveSectionFields(cms, "connection");
  const sourced = getEffectiveSectionFields(cms, "sourced");
  const home1 = connection.image1 || "/images/home-1.png";
  const home2 = connection.image2 || "/images/home-2.png";
  const home3 =
    sourced.image || "/images/home/responsible-sourcing-aerial.jpg";
  const sectionCms = (id: string) => getEffectiveSectionFields(cms, id);
  const featuredTestimonial = testimonials[0] ?? null;

  return (
    <>
      <HomeHero cms={getEffectiveSectionFields(cms, "hero")} />
      <section className="bg-white marketing-section pt-0">
        <div className="container-page -mt-4">
          <TraderRoleNotice variant="full" cms={sectionCms("trader-notice")} />
        </div>
      </section>
      <ConnectionSection
        home1={home1}
        home2={home2}
        cms={connection}
      />
      <CommoditiesWeTrade categories={categories} cms={sectionCms("commodities")} />
      <SourcedResponsibly home3={home3} cms={sourced} />
      <HomeLogisticsImageBand cms={sectionCms("logistics-image-band")} />
      <FoodSafetyAgencyMarquee cms={sectionCms("food-safety")} />
      <ProcessTimeline cms={sectionCms("process")} />
      <ShippingTerms cms={sectionCms("shipping")} />
      <PartnersHomeTeaser partners={getPartners()} cms={sectionCms("partners-teaser")} />
      <PackagingSection cms={sectionCms("packaging")} />
      <ReadyCtaBanner cms={sectionCms("cta-banner")} />
      <InsightsAndNotes
        featuredTestimonial={featuredTestimonial}
        cms={sectionCms("insights")}
        testimonialCms={sectionCms("testimonial")}
      />
    </>
  );
}
