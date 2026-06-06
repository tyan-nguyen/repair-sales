import { UserProfileDetailPage } from "@/components/admin/users/user-profile-detail-page";

type PageProps = {
  params: Promise<{
    user_id: string;
  }>;
};

export default async function AdminUserDetailPage({ params }: PageProps) {
  const { user_id } = await params;
  return <UserProfileDetailPage userId={user_id} />;
}
