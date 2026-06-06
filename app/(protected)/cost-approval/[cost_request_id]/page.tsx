import { CostApprovalDetailPage } from "@/components/cost-approval/cost-approval-detail-page";

type PageProps = {
  params: Promise<{
    cost_request_id: string;
  }>;
};

export default async function CostApprovalDetailRoute({ params }: PageProps) {
  const { cost_request_id } = await params;
  return <CostApprovalDetailPage costRequestId={cost_request_id} />;
}
