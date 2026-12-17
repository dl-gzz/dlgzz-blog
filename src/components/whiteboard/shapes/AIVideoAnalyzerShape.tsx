import { BaseBoxShapeUtil, HTMLContainer, type TLBaseShape } from 'tldraw';

interface AIVideoAnalyzerShapeProps {
  w: number;
  h: number;
}

type AIVideoAnalyzerShape = TLBaseShape<'ai_video_analyzer', AIVideoAnalyzerShapeProps>;

// Retain the old shape schema for saved tldraw boards only.

export class AIVideoAnalyzerShapeUtil extends BaseBoxShapeUtil<AIVideoAnalyzerShape> {
  static override type = 'ai_video_analyzer' as const;
  override canEdit() { return false; }
  override getDefaultProps(): AIVideoAnalyzerShapeProps {
    return { w: 380, h: 480 };
  }
  override component() {
    return <HTMLContainer>历史分析卡片 · 此功能已下线</HTMLContainer>;
  }
  override indicator(shape: AIVideoAnalyzerShape) {
    return <rect width={shape.props.w} height={shape.props.h} rx={12} />;
  }
}
